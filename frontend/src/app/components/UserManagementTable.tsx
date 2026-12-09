import React, { FC } from "react";
import {
  Users,
  Trash2,
  Pencil,
  Shield,
  ChevronDown,
  UserCheck,
  UserX,
  GraduationCap,
  Presentation,
  ShieldCheck,
} from "lucide-react";
import { User, UserRole } from "../data/users";

export const USER_ROLE_COLORS: Record<string, string> = {
  superadmin: "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300",
  admin: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300",
  teacher: "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300",
  student: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
};

export const USER_ROLE_LABELS: Record<string, string> = {
  superadmin: "SuperAdmin",
  admin: "Administrador",
  teacher: "Instructor",
  student: "Aprendiz",
};

export function parseUserProgramAndFicha(programRaw?: string): { programName: string; fichaNumber: string | null } {
  if (!programRaw || !programRaw.trim()) {
    return { programName: "Sin asignar", fichaNumber: null };
  }
  const clean = programRaw.trim();
  const fichaMatch = clean.match(/(?:ficha|f\.)?\s*[:#-]?\s*(\d{6,8})/i);
  if (fichaMatch) {
    const fichaNumber = fichaMatch[1];
    let programName = clean.replace(fichaMatch[0], "").replace(/[-–()]/g, "").trim();
    if (!programName) programName = "Formación Técnica";
    return { programName, fichaNumber };
  }
  return { programName: clean, fichaNumber: null };
}

export function renderUserRoleIcon(role: string) {
  if (role === "student") {
    return <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" />;
  }
  if (role === "teacher") {
    return <Presentation className="w-4 h-4 text-blue-600 shrink-0" />;
  }
  return <ShieldCheck className="w-4 h-4 text-purple-600 shrink-0" />;
}

export interface UserManagementTableProps {
  users: User[];
  currentUserId?: string;
  emptyFilteredMessage?: string;
  hasActiveFilters?: boolean;
  onToggleStatus: (userId: string) => void;
  onDeleteClick: (user: User) => void;
  onEditClick: (user: User) => void;
  onRoleChange: (userId: string, newRole: UserRole) => void;
  onViewPermissions: (user: User) => void;
}

export const UserManagementTable: FC<UserManagementTableProps> = ({
  users,
  currentUserId,
  emptyFilteredMessage,
  hasActiveFilters = false,
  onToggleStatus,
  onDeleteClick,
  onEditClick,
  onRoleChange,
  onViewPermissions,
}) => {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-semibold uppercase tracking-wider">
            <th className="text-left py-3.5 px-4 font-semibold">Usuario</th>
            <th className="text-left py-3.5 px-4 font-semibold">Documento</th>
            <th className="text-left py-3.5 px-4 font-semibold">Rol</th>
            <th className="text-left py-3.5 px-4 font-semibold">Programa / Ficha</th>
            <th className="text-left py-3.5 px-4 font-semibold">Estado</th>
            <th className="text-left py-3.5 px-4 font-semibold">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {users.map((user) => {
            const isSelf = Boolean(currentUserId && String(user.id) === String(currentUserId));
            const isTargetSuperAdmin = user.role === "superadmin";
            const programsList = Array.isArray((user as any).programs) ? (user as any).programs : [];

            return (
              <tr key={user.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                {/* Columna 1: Usuario */}
                <td className="py-3.5 px-4">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 border ${
                        user.role === "superadmin" || user.role === "admin"
                          ? "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-800"
                          : user.role === "teacher"
                          ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-800"
                          : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-800"
                      }`}
                    >
                      {(user.name || "U").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 max-w-[200px]">
                      <div className="flex items-center gap-2">
                        <span
                          className="truncate max-w-[200px] font-semibold text-slate-900 dark:text-slate-100 text-sm inline-block"
                          title={user.name}
                        >
                          {user.name}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-1.5 py-0.5 rounded-full font-medium shrink-0">
                            Tú
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-normal truncate max-w-[200px]" title={user.email}>
                        {user.email}
                      </p>
                    </div>
                  </div>
                </td>

                {/* Columna 2: Documento */}
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <span className="text-xs font-mono font-medium text-slate-700 dark:text-slate-300">
                    {user.docType ? `${user.docType} ` : ""}
                    {user.docNum || "—"}
                  </span>
                </td>

                {/* Columna 3: Rol (Select interactivo real persistente en PostgreSQL) */}
                <td className="py-3.5 px-4 whitespace-nowrap">
                  {(() => {
                    const currentRole = (user.role || 'APRENDIZ').toUpperCase();
                    const isProtectedSuperAdmin = currentRole === 'SUPERADMIN' || user.role === 'superadmin';
                    const selectVal = 
                      user.role === 'student' || currentRole === 'APRENDIZ' ? 'APRENDIZ' :
                      user.role === 'teacher' || currentRole === 'INSTRUCTOR' ? 'INSTRUCTOR' :
                      user.role === 'admin' || currentRole === 'ADMIN' || currentRole === 'ADMINISTRADOR' ? 'ADMINISTRADOR' :
                      currentRole;

                    return isSelf || isProtectedSuperAdmin ? (
                      <span
                        className="rounded-full px-3 py-1 text-xs font-semibold inline-flex items-center gap-1.5 opacity-90 cursor-not-allowed bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300"
                        title={isSelf ? "Tu cuenta activa (No modificable)" : "SuperAdmin (Protegido)"}
                      >
                        {renderUserRoleIcon(user.role)}
                        <span>{USER_ROLE_LABELS[user.role] || user.role}</span>
                      </span>
                    ) : (
                      <div className="relative inline-flex items-center text-left">
                        <select
                          value={selectVal}
                          disabled={currentRole === 'SUPERADMIN' || isProtectedSuperAdmin}
                          onChange={(e) => onRoleChange(user.id, e.target.value as any)}
                          className="rounded-lg pl-3 pr-8 py-1.5 text-xs font-semibold cursor-pointer transition-all border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:border-slate-400 shadow-xs focus:outline-none focus:ring-2 focus:ring-[#39A900] disabled:opacity-50 disabled:cursor-not-allowed appearance-none"
                          title="Cambiar rol institucional en PostgreSQL"
                        >
                          <option value="APRENDIZ">APRENDIZ</option>
                          <option value="INSTRUCTOR">INSTRUCTOR</option>
                          <option value="ADMINISTRADOR">ADMINISTRADOR</option>
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none opacity-60 text-slate-500" />
                      </div>
                    );
                  })()}
                </td>

                {/* Columna 4: Programa / Ficha en una sola línea compacta */}
                <td className="py-3.5 px-4 whitespace-nowrap">
                  {programsList.length > 0 ? (
                    <div className="flex items-center gap-1.5 max-w-[280px]">
                      <span className="text-xs text-slate-700 dark:text-slate-200 font-medium truncate max-w-[180px]" title={programsList[0].name}>
                        {programsList[0].name}
                      </span>
                      {programsList[0].ficha_code && (
                        <span className="font-mono text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 px-1.5 py-0.5 rounded font-semibold border border-emerald-200 dark:border-emerald-800 shrink-0">
                          {programsList[0].ficha_code}
                        </span>
                      )}
                    </div>
                  ) : (
                    (() => {
                      const { programName, fichaNumber } = parseUserProgramAndFicha(user.program);
                      return (
                        <div className="flex items-center gap-1.5 max-w-[280px]">
                          <span className="text-xs text-slate-700 dark:text-slate-200 font-medium truncate max-w-[180px]" title={user.program || "Sin asignar"}>
                            {programName}
                          </span>
                          {fichaNumber && (
                            <span className="font-mono text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 px-1.5 py-0.5 rounded font-semibold border border-emerald-200 dark:border-emerald-800 shrink-0">
                              {fichaNumber}
                            </span>
                          )}
                        </div>
                      );
                    })()
                  )}
                </td>

                {/* Columna 5: Estado */}
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => !isSelf && !isTargetSuperAdmin && onToggleStatus(user.id)}
                    disabled={isSelf || isTargetSuperAdmin}
                    title={
                      isSelf || isTargetSuperAdmin
                        ? "Estado protegido"
                        : `Alternar a ${user.status === "active" ? "Inactivo" : "Activo"}`
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                      user.status === "active"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100/80"
                        : "bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200/70"
                    } ${isSelf || isTargetSuperAdmin ? "opacity-60 cursor-not-allowed" : ""}`}
                  >
                    {user.status === "active" ? (
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <UserX className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    {user.status === "active" ? "Activo" : "Inactivo"}
                  </button>
                </td>

                {/* Columna 6: Acciones */}
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditClick(user)}
                      className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      title="Editar usuario"
                      aria-label={`Editar información de ${user.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewPermissions(user)}
                      className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors cursor-pointer"
                      title="Permisos"
                      aria-label={`Ver permisos de ${user.name}`}
                    >
                      <Shield className="w-4 h-4" />
                    </button>
                    {!isSelf && !isTargetSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => onDeleteClick(user)}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
                        title="Eliminar usuario"
                        aria-label={`Eliminar cuenta de ${user.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
          {users.length === 0 && (
            <tr>
              <td colSpan={6} className="py-16 text-center">
                <div className="flex flex-col items-center justify-center p-6 text-muted-foreground">
                  <div className="w-16 h-16 rounded-2xl bg-muted/50 flex items-center justify-center mb-3">
                    <Users className="w-8 h-8 text-muted-foreground/40" strokeWidth={1.5} />
                  </div>
                  <p className="text-base font-semibold text-foreground">No se encontraron usuarios</p>
                  <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                    {emptyFilteredMessage ||
                      (hasActiveFilters
                        ? "No hay resultados que coincidan con los filtros de búsqueda aplicados."
                        : "No hay usuarios registrados en el sistema institucional.")}
                  </p>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default UserManagementTable;
