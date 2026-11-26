"""Servicio único de despacho de correos WorkLex SENA vía Brevo SMTP TLS (Puerto 2525)."""
import os
import re
import time
import json
import fcntl
import socket
import smtplib
import logging
import threading
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from django.conf import settings

logger = logging.getLogger(__name__)


def _acquire_dedup(recipients: list[str], subject: str, text_body: str) -> tuple[bool, str]:
    lock_path = "/tmp/worklex_email_dedup.lock"
    store_path = "/tmp/worklex_email_dedup.json"
    now = time.time()
    otp_match = re.search(r"\b(\d{6})\b", f"{subject} {text_body or ''}")
    rec_key = ",".join(sorted(r.strip().lower() for r in recipients))
    dedup_key = f"otp:{rec_key}:{otp_match.group(1)}" if otp_match else f"msg:{rec_key}:{subject.strip()}"
    ttl = 90.0 if otp_match else 15.0
    try:
        with open(lock_path, "w") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            try:
                with open(store_path, "r", encoding="utf-8") as sf:
                    store = json.load(sf)
            except Exception:
                store = {}
            store = {k: ts for k, ts in store.items() if now - ts < 300.0}
            if dedup_key in store and (now - store[dedup_key]) < ttl:
                return False, dedup_key
            store[dedup_key] = now
            with open(store_path, "w", encoding="utf-8") as sf:
                json.dump(store, sf)
            return True, dedup_key
    except Exception:
        return True, dedup_key


def _release_dedup(dedup_key: str) -> None:
    try:
        with open("/tmp/worklex_email_dedup.lock", "w") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            with open("/tmp/worklex_email_dedup.json", "r", encoding="utf-8") as sf:
                store = json.load(sf)
            if dedup_key in store:
                del store[dedup_key]
                with open("/tmp/worklex_email_dedup.json", "w", encoding="utf-8") as sf:
                    json.dump(store, sf)
    except Exception:
        pass


def _send_via_brevo(recipients: list[str], subject: str, text_body: str, html_body: str = None) -> bool:
    allowed, dedup_key = _acquire_dedup(recipients, subject, text_body)
    if not allowed:
        print(f"[BREVO] Envío duplicado suprimido para {recipients}", flush=True)
        return True

    host = (os.getenv("EMAIL_HOST") or getattr(settings, "EMAIL_HOST", "smtp-relay.brevo.com")).strip()
    port = int(str(os.getenv("EMAIL_PORT") or getattr(settings, "EMAIL_PORT", 2525)).strip() or "2525")
    user = (os.getenv("EMAIL_HOST_USER") or getattr(settings, "EMAIL_HOST_USER", "c04ee6001@smtp-brevo.com")).strip()
    password = (os.getenv("EMAIL_HOST_PASSWORD") or getattr(settings, "EMAIL_HOST_PASSWORD", "")).strip()
    from_header = (os.getenv("DEFAULT_FROM_EMAIL") or getattr(settings, "DEFAULT_FROM_EMAIL", "WorkLex SENA <sworklex@gmail.com>")).strip()

    if not password:
        print("[BREVO ERROR] EMAIL_HOST_PASSWORD está vacía en el contenedor.", flush=True)
        _release_dedup(dedup_key)
        return False

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = from_header
    msg["To"] = ", ".join(recipients)
    msg["Reply-To"] = "sworklex@gmail.com"
    if text_body:
        msg.attach(MIMEText(text_body, "plain", "utf-8"))
    if html_body:
        msg.attach(MIMEText(html_body, "html", "utf-8"))

    for attempt in range(2):
        try:
            with smtplib.SMTP(host, port, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(user, password)
                server.sendmail("sworklex@gmail.com", recipients, msg.as_string())
            print(f"[BREVO OK] Correo enviado a {recipients}", flush=True)
            return True
        except Exception as exc:
            print(f"[BREVO ERROR intento {attempt + 1}] {recipients}: {exc}", flush=True)
            if attempt == 0:
                time.sleep(0.8)

    _release_dedup(dedup_key)
    return False


def build_institutional_email_html(
    title: str,
    headline: str,
    message: str,
    otp_code: str = None,
    warning: str = None,
) -> str:
    otp_block = ""
    if otp_code:
        otp_block = f"""
        <div style="margin:24px 0;text-align:center;">
          <div style="display:inline-block;background:#f0fdf4;border:2px dashed #39A900;border-radius:12px;padding:18px 32px;">
            <p style="margin:0 0 6px;font-size:11px;text-transform:uppercase;font-weight:700;color:#15803d;letter-spacing:1.5px;">Código de Verificación Seguro</p>
            <p style="margin:0;font-family:monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#00324D;">{otp_code}</p>
          </div>
          <p style="margin:8px 0 0;font-size:12px;color:#64748b;">Válido durante los próximos <strong>15 minutos</strong>.</p>
        </div>
        """
    warn_text = warning or "Nunca compartas este código con terceros."
    return f"""<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#1e293b;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
    <div style="background:#00324D;padding:22px 28px;border-bottom:4px solid #39A900;color:#ffffff;">
      <strong style="font-size:20px;">Work<span style="color:#39A900;">Lex</span> SENA</strong>
    </div>
    <div style="padding:28px;">
      <h2 style="margin:0 0 12px;color:#00324D;">{headline}</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">{message}</p>
      {otp_block}
      <p style="margin-top:20px;font-size:12px;color:#64748b;">{warn_text}</p>
    </div>
  </div>
</body>
</html>"""


def send_otp_email(recipient_email: str, otp_code: str, **kwargs) -> bool:
    subject = f"Código de Verificación - WorkLex SENA"
    html_body = build_institutional_email_html(
        title=subject,
        headline="Verificación de Seguridad",
        message="Usa el siguiente código de verificación de 6 dígitos para continuar:",
        otp_code=str(otp_code),
    )
    text_body = f"WorkLex SENA\n\nTu código de verificación es: {otp_code}\n\nVálido por 15 minutos."
    ok = _send_via_brevo([recipient_email], subject, text_body, html_body)
    if not ok:
        print(f"[WORKLEX SENA OTP FALLBACK] Código OTP para {recipient_email}: {otp_code}", flush=True)
    return ok


def send_transactional_email(
    recipient_email: str,
    subject: str,
    message: str,
    html_message: str = None,
    **kwargs,
) -> bool:
    recipients = [recipient_email] if isinstance(recipient_email, str) else list(recipient_email)
    return _send_via_brevo(recipients, subject, message, html_message)


def send_otp_email_async(
    email: str,
    code: str,
    reason: str = "verificación de acceso",
    is_registration: bool = False,
    first_name: str = "Usuario",
    **kwargs,
) -> None:
    subject = "Activa tu Cuenta - WorkLex SENA" if is_registration else "Código de Verificación - WorkLex SENA"
    headline = f"Hola {first_name}, confirma tu registro" if is_registration else f"Hola {first_name}, verifica tu acceso"
    msg_text = f"Hemos recibido una solicitud de {reason} en WorkLex SENA. Ingresa el siguiente cdddigo:"
    html_body = build_institutional_email_html(title=subject, headline=headline, message=msg_text, otp_code=str(code))
    plain_text = f"WorkLex SENA\n\nHola {first_name}, tu código de verificación es: {code}\n\nVálido por 15 minutos."

    def _worker():
        if not _send_via_brevo([email], subject, plain_text, html_body):
            print(f"[WORKLEX SENA OTP FALLBACK] Código OTP para {email}: {code}", flush=True)

    threading.Thread(target=_worker, daemon=True).start()


def send_plain_verification_email(
    user_email: str,
    codigo_verificacion: str,
    first_name: str = "Usuario",
    **kwargs,
) -> bool:
    return send_otp_email(recipient_email=user_email, otp_code=codigo_verificacion)


def _send_otp_task(email: str, code: str, subject: str, plain_msg: str, html_msg: str, reason: str = "", **kwargs):
    if not _send_via_brevo([email], subject, plain_msg, html_msg):
        print(f"[WORKLEX SENA OTP FALLBACK] Código OTP para {email}: {code}", flush=True)


def _send_via_resend(email: str, subject: str, plain_msg: str, html_msg: str, api_key: str = "", **kwargs) -> bool:
    return send_transactional_email(
        recipient_email=email,
        subject=subject,
        message=plain_msg,
        html_message=html_msg if html_msg != plain_msg else None,
    )
