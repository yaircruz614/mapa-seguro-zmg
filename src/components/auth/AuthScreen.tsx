"use client";

import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, HeartHandshake, LockKeyhole, Mail, ShieldCheck, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { UserRole } from "@/types";

const destinations: Record<UserRole, string> = {
  [UserRole.ADMIN]: "/admin/dashboard",
  [UserRole.TUTOR]: "/tutor/dashboard",
  [UserRole.STUDENT]: "/student/explore",
  [UserRole.PARENT]: "/parent/manage",
  [UserRole.ASSISTED]: "/assisted/profile",
};

export default function AuthScreen() {
  const router = useRouter();
  const { enterAsGuest, signIn, signUp, completeOnboarding, isConfigured, user, role } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (role) router.replace(destinations[role]);
  }, [role, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) return setError("Escribe un correo válido.");
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");

    setIsSubmitting(true);
    const result = mode === "signup"
      ? await signUp(normalizedEmail, password)
      : await signIn(normalizedEmail, password);
    setIsSubmitting(false);
    if (result.error) return setError(result.error);
    if (mode === "signup" && "needsConfirmation" in result && result.needsConfirmation) {
      setNotice("Revisa tu correo para confirmar la cuenta antes de elegir tu perfil.");
    }
  }

  async function handleOnboarding() {
    if (!selectedRole) return setError("Selecciona una opción para continuar.");
    setIsSubmitting(true);
    const result = await completeOnboarding(selectedRole);
    setIsSubmitting(false);
    if (result.error) return setError(result.error);
    router.replace(destinations[selectedRole]);
  }

  if (user && !role) {
    return (
      <main className="min-h-dvh overflow-y-auto bg-brand-dark px-5 py-8 text-gray-200 sm:px-8">
        <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-3xl items-center justify-center">
          <section className="w-full rounded-2xl border border-brand-border bg-brand-panel p-7 shadow-2xl sm:p-12">
            <p className="mb-10 flex items-center gap-2 font-display text-xl font-bold tracking-tight"><span className="h-2.5 w-2.5 rounded-full bg-accent-green shadow-[0_0_14px_#34d399]" /> Mapa seguro ZMG</p>
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-accent-green">Configura tu experiencia</p>
            <h1 className="mt-3 font-display text-3xl text-white sm:text-4xl">Elige el perfil que vas a administrar</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-gray-400">Selecciona la opción que describe a la persona que usará o administrará la cuenta.</p>
            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <RoleOption active={selectedRole === UserRole.PARENT} icon={<ShieldCheck size={22} />} title="Padre o tutor responsable" detail="Administra perfiles de menores y personas que requieren apoyo." example="Ejemplo: mamá, papá o responsable legal." onClick={() => setSelectedRole(UserRole.PARENT)} />
              <RoleOption active={selectedRole === UserRole.STUDENT} icon={<UserRound size={22} />} title="Niño o menor de edad" detail="Perfil para una persona menor de edad, vinculado a un responsable." example="Ejemplo: hijo, hija o adolescente." onClick={() => setSelectedRole(UserRole.STUDENT)} />
              <RoleOption active={selectedRole === UserRole.ASSISTED} icon={<HeartHandshake size={22} />} title="Persona que requiere apoyo" detail="Para personas con necesidades de asistencia o personas mayores." example="Su perfil lo administra un padre, tutor o responsable." onClick={() => setSelectedRole(UserRole.ASSISTED)} />
            </div>
            <p className="mt-5 rounded-lg border border-brand-border bg-brand-dark/40 px-3 py-3 text-xs leading-5 text-gray-400">Los perfiles de menores y personas que requieren apoyo deben estar vinculados a un padre, tutor o responsable.</p>
            {error && <p role="alert" className="mt-5 rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-sm text-accent-red">{error}</p>}
            <button disabled={isSubmitting} onClick={() => void handleOnboarding()} className="mt-7 w-full rounded-lg bg-accent-green px-4 py-3 font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? "Guardando..." : "Continuar"}</button>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh overflow-y-auto bg-brand-dark px-5 py-8 text-gray-200 sm:px-8">
      <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-5xl items-center justify-center">
        <section className="grid w-full overflow-hidden rounded-2xl border border-brand-border bg-brand-panel shadow-2xl md:grid-cols-[1.05fr_0.95fr]">
          <div className="flex flex-col justify-between bg-[radial-gradient(circle_at_top_left,_rgba(52,211,153,0.18),_transparent_45%)] p-7 sm:p-12">
            <div><p className="mb-10 flex items-center gap-2 font-display text-xl font-bold tracking-tight"><span className="h-2.5 w-2.5 rounded-full bg-accent-green shadow-[0_0_14px_#34d399]" /> Mapa seguro ZMG</p><p className="mb-3 font-mono text-xs uppercase tracking-[0.22em] text-accent-green">Mapa de seguridad ZMG</p><h1 className="max-w-md font-display text-4xl leading-tight text-white sm:text-5xl">Muévete con más información.</h1><p className="mt-5 max-w-md text-sm leading-6 text-gray-400">Consulta zonas, puntos de apoyo y rutas seguras en la Zona Metropolitana de Guadalajara.</p></div>
            <button type="button" onClick={enterAsGuest} className="mt-12 flex w-full items-center justify-between rounded-xl border border-accent-green/40 bg-accent-green/10 px-4 py-4 text-left text-sm text-white transition hover:bg-accent-green/20"><span><strong className="block">Continuar como invitado</strong><span className="text-xs text-gray-400">Explora el mapa sin crear una cuenta</span></span><ArrowRight size={18} className="text-accent-green" /></button>
          </div>
          <div className="border-t border-brand-border bg-brand-card/60 p-7 sm:p-12 md:border-l md:border-t-0">
            <div className="mb-7 flex gap-6 border-b border-brand-border text-sm"><button type="button" onClick={() => { setMode("signin"); setError(null); }} className={`border-b-2 pb-3 ${mode === "signin" ? "border-accent-green text-white" : "border-transparent text-gray-500"}`}>Iniciar sesión</button><button type="button" onClick={() => { setMode("signup"); setError(null); }} className={`border-b-2 pb-3 ${mode === "signup" ? "border-accent-green text-white" : "border-transparent text-gray-500"}`}>Registrarme</button></div>
            <h2 className="font-display text-2xl text-white">{mode === "signin" ? "Bienvenido de vuelta" : "Crea tu cuenta"}</h2><p className="mt-2 text-sm text-gray-400">{mode === "signin" ? "Accede para continuar." : "Primero usaremos solo tus datos básicos."}</p>
            <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate><label className="block text-sm text-gray-300"><span className="mb-2 block">Correo electrónico</span><span className="flex items-center gap-3 rounded-lg border border-brand-border bg-brand-dark px-3"><Mail size={16} className="text-gray-500" /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-transparent py-3 text-white outline-none" autoComplete="email" /></span></label><label className="block text-sm text-gray-300"><span className="mb-2 block">Contraseña</span><span className="flex items-center gap-3 rounded-lg border border-brand-border bg-brand-dark px-3"><LockKeyhole size={16} className="text-gray-500" /><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-transparent py-3 text-white outline-none" autoComplete={mode === "signin" ? "current-password" : "new-password"} /></span></label>{error && <p role="alert" className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-sm text-accent-red">{error}</p>}{notice && <p role="status" className="rounded-lg border border-accent-green/30 bg-accent-green/10 px-3 py-2 text-sm text-accent-green">{notice}</p>}{!isConfigured && <p className="text-xs text-gray-500">El acceso por cuenta requiere configurar Supabase. El modo invitado está disponible.</p>}<button disabled={isSubmitting || !isConfigured} className="w-full rounded-lg bg-accent-green px-4 py-3 font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">{isSubmitting ? "Procesando..." : mode === "signin" ? "Entrar" : "Crear cuenta"}</button></form>
          </div>
        </section>
      </div>
    </main>
  );
}

function RoleOption({ active, icon, title, detail, example, onClick }: { active: boolean; icon: React.ReactNode; title: string; detail: string; example: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-pressed={active} className={`rounded-xl border p-4 text-left transition ${active ? "border-accent-green bg-accent-green/10 text-white" : "border-brand-border bg-brand-dark/40 text-gray-400 hover:border-gray-400"}`}><span className={active ? "text-accent-green" : "text-gray-500"}>{icon}</span><strong className="mt-3 block text-sm">{title}</strong><span className="mt-1 block text-xs leading-5">{detail}</span><span className="mt-2 block text-[11px] leading-4 text-gray-500">{example}</span></button>;
}
