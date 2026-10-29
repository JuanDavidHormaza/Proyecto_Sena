import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

interface Props {
  children: ReactNode;
  allowedRoles: string[];
}

export function ProtectedRoute({ children, allowedRoles }: Props) {
  const { user, isLoading, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  const isAuthLoading = Boolean(isLoading || loading);

  // 1. Mientras la autenticación esté resolviéndose, renderizar pantalla de carga institucional.
  // NUNCA intentar montar los componentes hijos (children) antes de que el estado esté confirmado.
  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Verificando sesión segura...</p>
      </div>
    );
  }

  // 2. Si no hay usuario ni autenticación confirmada, redirigir a /login de forma segura con replace
  if (!user && !isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 3. Si el estado de usuario aún no ha terminado de asignarse en memoria, retener antes de montar hijos
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Cargando perfil...</p>
      </div>
    );
  }

  const roles = user.roles || [];
  const isDualRole = Boolean(
    user.is_dual_role ||
    user.isDualRole ||
    (roles.includes("INSTRUCTOR") && roles.includes("APRENDIZ")) ||
    (user.availableRoles && user.availableRoles.includes("teacher") && user.availableRoles.includes("student")) ||
    sessionStorage.getItem("is_dual_role") === "true" ||
    sessionStorage.getItem("isDualRole") === "true"
  );

  const activeRole = (
    user.active_role ||
    user.activeRole ||
    sessionStorage.getItem("active_role") ||
    sessionStorage.getItem("activeRole") ||
    (user.role === "teacher" ? "INSTRUCTOR" : "APRENDIZ")
  ).toUpperCase();

  const effectiveRole = (user.role === "admin" || user.role === "superadmin") ? user.role : (activeRole === "INSTRUCTOR" ? "teacher" : "student");

  // Permitir acceso si el rol del usuario está permitido, o si tiene rol activo correspondiente
  const hasAccess =
    allowedRoles.includes(user.role) ||
    allowedRoles.includes(effectiveRole) ||
    (isDualRole && (allowedRoles.includes("student") || allowedRoles.includes("teacher"))) ||
    (user.role === "admin" || user.role === "superadmin");

  if (!hasAccess) {
    if (user.role === "admin" || user.role === "superadmin") return <Navigate to="/admin" replace />;
    if (effectiveRole === "teacher" || user.role === "teacher") return <Navigate to="/instructor/dashboard" replace />;
    if (effectiveRole === "student" || user.role === "student") return <Navigate to="/dashboard" replace />;
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
