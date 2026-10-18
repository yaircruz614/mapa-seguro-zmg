"use client";

import { useState, useTransition } from "react";
import { Check, Pause, Play, ThumbsDown, Trash2 } from "lucide-react";
import { deleteUser, setUserSuspended, verifyTutor } from "@/app/admin/actions";
import type { AdminUserRow } from "@/lib/auth/admin-data";
import { UserRole } from "@/types";

type ActionResult = { error: string | null; success: string | null };

export default function UserTable({ users }: { users: AdminUserRow[] }) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ id: string; error?: string; success?: string } | null>(null);

  function run(userId: string, operation: () => Promise<ActionResult>) {
    setPendingId(userId);
    startTransition(async () => {
      setFeedback(null);
      const result = await operation();
      setFeedback({ id: userId, error: result.error ?? undefined, success: result.success ?? undefined });
      setPendingId(null);
    });
  }

  return (
    <div id="users" className="overflow-hidden rounded-xl border border-brand-border bg-brand-panel">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-brand-border bg-brand-dark/50 text-[11px] uppercase tracking-wider text-gray-500">
            <tr><th className="px-5 py-4">Usuario</th><th className="px-5 py-4">Correo</th><th className="px-5 py-4">Rol</th><th className="px-5 py-4">Verificacion</th><th className="px-5 py-4">Estado</th><th className="px-5 py-4 text-right">Acciones</th></tr>
          </thead>
          <tbody className="divide-y divide-brand-border">
            {users.map((user) => {
              const rowPending = isPending && pendingId === user.id;
              return (
                <tr key={user.id} className="text-gray-300">
                  <td className="px-5 py-4"><span className="block font-medium text-white">{user.name}</span><span className="font-mono text-[10px] text-gray-600">{user.id}</span></td>
                  <td className="px-5 py-4 text-gray-400">{user.email}</td>
                  <td className="px-5 py-4"><RoleBadge role={user.role} /></td>
                  <td className="px-5 py-4 text-xs text-gray-400">{user.role === UserRole.TUTOR ? user.verificationStatus ?? "PENDING" : "No aplica"}</td>
                  <td className="px-5 py-4"><span className={user.isSuspended ? "text-accent-red" : "text-accent-green"}>{user.isSuspended ? "Suspendido" : "Activo"}</span></td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button disabled={rowPending} onClick={() => run(user.id, () => setUserSuspended(user.id, !user.isSuspended))} title={user.isSuspended ? "Reactivar usuario" : "Suspender usuario"} aria-label={user.isSuspended ? "Reactivar usuario" : "Suspender usuario"} className="rounded-md border border-brand-border p-2 text-gray-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-30">{rowPending ? "..." : user.isSuspended ? <Play size={15} /> : <Pause size={15} />}</button>
                      {user.role === UserRole.TUTOR && <>
                        <button disabled={rowPending || user.verificationStatus === "APPROVED"} onClick={() => run(user.id, () => verifyTutor(user.id, "APPROVED"))} title="Aprobar tutor" aria-label="Aprobar tutor" className="rounded-md border border-brand-border p-2 text-accent-green hover:bg-accent-green/10 disabled:cursor-not-allowed disabled:opacity-30"><Check size={15} /></button>
                        <button disabled={rowPending || user.verificationStatus === "REJECTED"} onClick={() => run(user.id, () => verifyTutor(user.id, "REJECTED"))} title="Rechazar tutor" aria-label="Rechazar tutor" className="rounded-md border border-brand-border p-2 text-accent-red hover:bg-accent-red/10 disabled:cursor-not-allowed disabled:opacity-30"><ThumbsDown size={15} /></button>
                      </>}
                      <button disabled={rowPending} onClick={() => { if (window.confirm(`¿Eliminar permanentemente a ${user.email}?`)) run(user.id, () => deleteUser(user.id)); }} title="Eliminar usuario" aria-label="Eliminar usuario" className="rounded-md border border-brand-border p-2 text-accent-red hover:bg-accent-red/10 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={15} /></button>
                    </div>
                    {feedback?.id === user.id && <p role={feedback.error ? "alert" : "status"} className={`mt-2 text-right text-xs ${feedback.error ? "text-accent-red" : "text-accent-green"}`}>{feedback.error ?? feedback.success}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {users.length === 0 && <p className="px-5 py-10 text-center text-sm text-gray-500">No hay usuarios que coincidan con la busqueda.</p>}
    </div>
  );
}

function RoleBadge({ role }: { role: UserRole | null }) {
  const labels: Record<UserRole, string> = { [UserRole.ADMIN]: "Administrador", [UserRole.TUTOR]: "Tutor académico", [UserRole.STUDENT]: "Menor de edad", [UserRole.PARENT]: "Responsable", [UserRole.ASSISTED]: "Persona que requiere apoyo" };
  const label = role ? labels[role] : "Sin onboarding";
  const color = role === UserRole.ADMIN ? "text-accent-purple border-accent-purple/30" : role === UserRole.TUTOR ? "text-accent-blue border-accent-blue/30" : role === UserRole.STUDENT ? "text-accent-green border-accent-green/30" : role === UserRole.ASSISTED ? "text-accent-yellow border-accent-yellow/30" : "text-gray-400 border-brand-border";
  return <span className={`rounded-full border px-2 py-1 text-[10px] font-medium ${color}`}>{label}</span>;
}
