"""
EmailService - Servicio de despacho de correo multidominio para WorkLex SENA.
Intenta primero vía Resend HTTPS API (443) y ante límite sandbox (403) despacha automáticamente
vía Brevo SMTP TLS (puerto 2525).
"""

import os
import smtplib
import logging
import threading
import requests
import socket
try:
    import urllib3.util.connection as _urllib3_cn
    _urllib3_cn.allowed_gai_family = lambda: socket.AF_INET
except Exception:
    pass

from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from django.conf import settings

logger = logging.getLogger(__name__)


def _send_via_brevo_smtp(recipients: list[str], subject: str, text_body: str, html_body: str = None) -> bool:
    smtp_host = (os.getenv("EMAIL_HOST") or getattr(settings, "EMAIL_HOST", "smtp-relay.brevo.com")).strip()
    smtp_port = int(str(os.getenv("EMAIL_PORT") or getattr(settings, "EMAIL_PORT", 2525)).strip() or "2525")
    smtp_user = (os.getenv("EMAIL_HOST_USER") or getattr(settings, "EMAIL_HOST_USER", "c04ee6001@smtp-brevo.com")).strip()
    smtp_pass = (os.getenv("EMAIL_HOST_PASSWORD") or getattr(settings, "EMAIL_HOST_PASSWORD", "")).strip()
    from_header = (os.getenv("DEFAULT_FROM_EMAIL") or getattr(settings, "DEFAULT_FROM_EMAIL", "WorkLex SENA <sworklex@gmail.com>")).strip()

    if not smtp_pass:
        logger.warning("EMAIL_HOST_PASSWORD no configurada para respaldo Brevo SMTP.")
        return False

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = from_header
        msg["To"] = ", ".join(recipients)
        msg["Reply-To"] = "sworklex@gmail.com"

        if text_body:
            msg.attach(MIMEText(text_body, "plain", "utf-8"))
        if html_body:
            msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_pass)
            server.sendmail("sworklex@gmail.com", recipients, msg.as_string())

        logger.info("Correo enviado exitosamente a %s vía Brevo SMTP (%s:%s)", recipients, smtp_host, smtp_port)
        return True
    except Exception as exc:
        logger.error("Error enviando vía Brevo SMTP a %s: %s", recipients, exc)
        return False


def _send_unified(recipients: list[str], subject: str, text_body: str, html_body: str = None) -> bool:
    api_key = (os.getenv("RESEND_API_KEY") or getattr(settings, "RESEND_API_KEY", "") or "").strip()
    from_email = (
        os.getenv("RESEND_FROM_EMAIL", "").strip()
        or getattr(settings, "RESEND_FROM_EMAIL", "").strip()
        or "onboarding@resend.dev"
    )

    # 1. Intento vía Resend HTTPS API
    if api_key:
        payload = {
            "from": from_email,
            "to": recipients,
            "subject": subject,
            "text": text_body or subject,
        }
        if html_body:
            payload["html"] = html_body

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }

        try:
            response = requests.post("https://api.resend.com/emails", json=payload, headers=headers, timeout=10)
            if response.status_code in (200, 201):
                logger.info("Correo enviado exitosamente a %s vía Resend", recipients)
                return True
            logger.warning("Resend devolvió (%s), activando respaldo Brevo SMTP...", response.status_code)
        except Exception as exc:
            logger.warning("Excepción conectando a Resend (%s), activando respaldo Brevo SMTP...", exc)

    # 2. Respaldo automático multidominio vía Brevo SMTP (puerto 2525)
    return _send_via_brevo_smtp(recipients, subject, text_body, html_body)


def send_otp_email(recipient_email: str, otp_code: str) -> bool:
    """
    Envía el cdddigo de verificación OTP (Resend con respaldo automático Brevo SMTP).
    """
    subject = "Cdddigo de Verificación - WorkLex SENA"
    html_body = build_institutional_email_html(
        title=subject,
        headline="Verificación de Seguridad",
        message="Usa el siguiente código de verificación de 6 dígitos para continuar en la plataforma:",
        otp_code=otp_code,
    )
    text_body = (
        f"WorkLex SENA\n\n"
        f"Tu código de verificación es: {otp_code}\n\n"
        f"Este código es válido por 10 minutos. Si no lo solicitaste, puedes ignorar este mensaje."
    )

    if _send_unified([recipient_email], subject, text_body, html_body):
        return True

    print(f"[WORKLEX SENA OTP FALLBACK] Código OTP para {recipient_email}: {otp_code}")
    return False


def send_transactional_email(
    recipient_email: str,
    subject: str,
    message: str,
    html_message: str = None,
) -> bool:
    """
    Envía un correo transaccional general.
    """
    recipients = [recipient_email] if isinstance(recipient_email, str) else list(recipient_email)
    return _send_unified(recipients, subject, message, html_message)


def send_otp_email_async(
    email: str,
    code: str,
    reason: str = "verificación de acceso",
    is_registration: bool = False,
    first_name: str = "Usuario",
) -> None:
    """
    Despacha el correo de verificación OTP de manera asíncrona y no bloqueante.
    """
    subject = "Activa tu Cuenta - WorkLex SENA" if is_registration else "Código de Verificación - WorkLex SENA"
    headline = f"Hola {first_name}, confirma tu registro" if is_registration else f"Hola {first_name}, verifica tu acceso"
    msg_text = (
        f"Hemos recibido una solicitud de {reason} en WorkLex SENA. "
        f"Ingresa el siguiente código de seguridad para completar el proceso:"
    )
    html_body = build_institutional_email_html(
        title=subject,
        headline=headline,
        message=msg_text,
        otp_code=code,
    )
    plain_text = f"WorkLex SENA\n\nHola {first_name}, tu código de verificación es: {code}\n\nVálido por 10 minutos."

    def _worker():
        if not _send_unified([email], subject, plain_text, html_body):
            print(f"[WORKLEX SENA OTP FALLBACK] Cdddigo OTP para {email}: {code}")

    t = threading.Thread(target=_worker, daemon=True)
    t.start()


def send_plain_verification_email(
    user_email: str,
    codigo_verificacion: str,
    first_name: str = "Usuario",
) -> bool:
    """
    Envío de verificación mediante el servicio unificado.
    """
    return send_otp_email(recipient_email=user_email, otp_code=codigo_verificacion)


def _send_otp_task(email: str, code: str, subject: str, plain_msg: str, html_msg: str, reason: str = ""):
    """
    Alias de compatibilidad interna.
    """
    if not _send_unified([email], subject, plain_msg, html_msg):
        print(f"[WORKLEX SENA OTP FALLBACK] Código OTP para {email}: {code}")


def _send_via_resend(email: str, subject: str, plain_msg: str, html_msg: str, api_key: str) -> bool:
    """
    Alias de compatibilidad para envío directo.
    """
    return send_transactional_email(
        recipient_email=email,
        subject=subject,
        message=plain_msg,
        html_message=html_msg if html_msg != plain_msg else None,
    )


def build_institutional_email_html(
    title: str,
    headline: str,
    message: str,
    otp_code: str = None,
    warning: str = None,
) -> str:
    """
    Construye una plantilla de correo electrónico HTML institucional SENA / WorkLex.
    """
    otp_block = ""
    if otp_code:
        otp_block = f"""
        <div style="margin: 28px 0; text-align: center;">
          <div style="display: inline-block; background-color: #f0fdf4; border: 2px dashed #39A900; border-radius: 12px; padding: 18px 32px;">
            <p style="margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; font-weight: 700; color: #15803d; letter-spacing: 1.5px;">Código de Verificación Seguro</p>
            <p style="margin: 0; font-family: 'Courier New', Courier, monospace, sans-serif; font-size: 34px; font-weight: 800; letter-spacing: 10px; color: #00324D;">{otp_code}</p>
          </div>
          <p style="margin: 8px 0 0 0; font-size: 12px; color: #64748b;">Válido únicamente durante los próximos <strong>10 minutos</strong>.</p>
        </div>
        """

    warning_block = ""
    if warning:
        warning_block = f"""
        <div style="margin-top: 20px; padding: 12px 16px; background-color: #fffbeb; border-left: 4px solid #f59e0b; border-radius: 6px; font-size: 12px; color: #92400e; line-height: 1.5;">
          <strong>Nota de seguridad:</strong> {warning}
        </div>
        """
    else:
        warning_block = """
        <div style="margin-top: 20px; padding: 12px 16px; background-color: #f8fafc; border-left: 4px solid #94a3b8; border-radius: 6px; font-size: 12px; color: #475569; line-height: 1.5;">
          <strong>Seguridad:</strong> Nunca compartas este código con terceros ni con personal no autorizado. El equipo de soporte SENA jamás te solicitará tu código por teléfono ni redes sociales.
        </div>
        """

    return f"""<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f1f5f9; padding: 30px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); border: 1px solid #e2e8f0;" cellspacing="0" cellpadding="0">
          <tr>
            <td style="background-color: #00324D; padding: 24px 30px; text-align: left; border-bottom: 4px solid #39A900;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left">
                    <span style="font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: 0.5px;">Work<span style="color: #39A900;">Lex</span> <span style="font-size: 13px; font-weight: 600; color: #93c5fd; background: rgba(255,255,255,0.12); padding: 3px 8px; border-radius: 6px; margin-left: 6px;">SENA</span></span>
                  </td>
                  <td align="right">
                    <span style="font-size: 11px; font-weight: 700; color: #e2e8f0; text-transform: uppercase; letter-spacing: 1px;">Dirección de Formación</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 30px 24px 30px;">
              <h1 style="margin: 0 0 12px 0; font-size: 20px; font-weight: 700; color: #00324D; line-height: 1.3;">{headline}</h1>
              <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">{message}</p>
              {otp_block}
              {warning_block}
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8fafc; padding: 20px 30px; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 600; color: #64748b;">Servicio Nacional de Aprendizaje SENA — Colombia</p>
              <p style="margin: 0 0 8px 0; font-size: 11px; color: #94a3b8;">Plataforma Institucional de Bilingüismo y Evaluación Lingüística Adaptativa</p>
              <p style="margin: 0; font-size: 10px; color: #cbd5e1;">Este es un mensaje generado automáticamente por el sistema de seguridad WorkLex SENA. Por favor, no respondas a este correo.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""
