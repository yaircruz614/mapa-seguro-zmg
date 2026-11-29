"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { UserRole } from "@/types";
import StudentProfileDashboard from "@/components/student/StudentProfileDashboard";

const copy: Record<UserRole, { title: string; detail: string }> = {
  [UserRole.ADMIN]: { title: "Centro de comando", detail: "Administra usuarios, perfiles y operaciones de la plataforma." },
  [UserRole.TUTOR]: { title: "Gestión como tutor legal", detail: "Administra la información de las personas que están bajo tu responsabilidad." },
  [UserRole.STUDENT]: { title: "Explorar aprendizaje", detail: "Encuentra opciones de aprendizaje adecuadas para tus metas." },
  [UserRole.PARENT]: { title: "Gestión de personas a tu cargo", detail: "Administra perfiles de niños, personas que requieren apoyo y personas mayores bajo tu responsabilidad." },
  [UserRole.ASSISTED]: { title: "Perfil de apoyo", detail: "Tu perfil debe estar vinculado a un padre, tutor o responsable para recibir acompañamiento." },
};

export default function RoleLanding({ role }: { role: UserRole }) {
  const { signOut } = useAuth();
  if (role === UserRole.STUDENT) return <StudentProfileDashboard />;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-brand-dark px-5 text-gray-200">
      <section className="w-full max-w-xl rounded-2xl border border-brand-border bg-brand-panel p-8 shadow-2xl sm:p-12">
        <p className="font-display text-xl font-bold text-white">Mapa seguro ZMG</p>
        <p className="mt-10 font-mono text-xs uppercase tracking-[0.22em] text-accent-green">{role}</p>
        <h1 className="mt-3 font-display text-4xl text-white">{copy[role].title}</h1>
        <p className="mt-4 text-sm leading-6 text-gray-400">{copy[role].detail}</p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {(role === UserRole.TUTOR || role === UserRole.PARENT) && (
            <Link
              href="/parent/manage"
              className="rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300"
            >
              Ir a la consola del responsable
            </Link>
          )}
          <button
            onClick={() => void signOut()}
            className="rounded-lg border border-brand-border px-4 py-3 text-sm text-gray-300 transition hover:border-white hover:text-white"
          >
            Cerrar sesión
          </button>
        </div>
      </section>
    </main>
  );
}
