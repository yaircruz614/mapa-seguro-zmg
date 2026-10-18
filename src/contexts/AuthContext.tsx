// ══════════════════════════════════════════════
//  src/contexts/AuthContext.tsx — Estado de sesión y modo invitado
// ══════════════════════════════════════════════

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { UserRole, type UserProfile } from "@/types";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

interface AuthContextValue {
  user: UserProfile | null;
  session: Session | null;
  role: UserRole | null;
  profile: UserProfile | null;
  isGuest: boolean;
  isLoading: boolean;
  isConfigured: boolean;
  authError: string | null;
  enterAsGuest: () => void;
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  completeOnboarding: (role: UserRole) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

interface PublicProfileRow {
  id: string;
  role: string | null;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const isConfigured = isSupabaseConfigured();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) {
      setIsLoading(false);
      return;
    }

    const supabase = createClient();
    let mounted = true;
    void supabase.auth.getSession().then(async ({ data, error }) => {
      if (!mounted) return;
      if (error) setAuthError("No se pudo recuperar la sesión. Intenta nuevamente.");
      setSession(data.session);
      if (data.session?.user) await loadProfile(data.session.user.id);
      else setUser(null);
      setIsLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setSession(session);
      if (session?.user) void loadProfile(session.user.id);
      else setUser(null);
      setIsGuest(false);
      setAuthError(null);
      setIsLoading(false);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [isConfigured]);

  function enterAsGuest() {
    setAuthError(null);
    setUser(null);
    setIsGuest(true);
  }

  async function loadProfile(userId: string) {
    const supabase = createClient();
    const { data: baseProfile, error } = await supabase
      .from("users")
      .select("id, role")
      .eq("id", userId)
      .maybeSingle();
    if (error || !baseProfile) {
      setUser(null);
      setAuthError("La sesión inició, pero no se pudo cargar el perfil. Verifica la configuración de usuarios en Supabase.");
      return;
    }
    const authUser = (await supabase.auth.getUser()).data.user;
    const profile = baseProfile as PublicProfileRow;
    setUser({
      ...toUserProfile(authUser ?? { id: userId }),
      role: parseRole(profile.role),
    });
  }

  async function signUp(email: string, password: string) {
    if (!isConfigured) return { error: "La autenticación no está configurada en este entorno.", needsConfirmation: false };
    const { data, error } = await createClient().auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) return { error: readableAuthError(error.message), needsConfirmation: false };
    if (data.user && data.session) {
      setSession(data.session);
      await loadProfile(data.user.id);
    }
    return { error: null, needsConfirmation: !data.session };
  }

  async function signIn(email: string, password: string) {
    if (!isConfigured) return { error: "La autenticación no está configurada en este entorno." };
    const { data, error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) return { error: readableAuthError(error.message) };
    setSession(data.session);
    if (data.user) await loadProfile(data.user.id);
    return { error: null };
  }

  async function completeOnboarding(role: UserRole) {
    if (!isConfigured || !session?.user) return { error: "No hay una sesión activa." };
    const supabase = createClient();
    const { error } = await supabase.from("users").update({ role }).eq("id", session.user.id);
    if (error) return { error: "No se pudo guardar el perfil. Intenta nuevamente." };
    await loadProfile(session.user.id);
    return { error: null };
  }

  async function signOut() {
    if (isConfigured) await createClient().auth.signOut();
    setUser(null);
    setSession(null);
    setIsGuest(false);
  }

  return <AuthContext.Provider value={{ user, session, role: user?.role ?? null, profile: user, isGuest, isLoading, isConfigured, authError, enterAsGuest, signUp, signIn, completeOnboarding, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}

function toUserProfile(user: { id: string; email?: string; user_metadata?: Record<string, unknown> }): UserProfile {
  const name = typeof user.user_metadata?.name === "string" ? user.user_metadata.name : user.email?.split("@")[0] ?? "Usuario";
  return { id: user.id, name, email: user.email, role: null, age: null, gender: "" };
}

function parseRole(role: unknown): UserRole | null {
  return role === UserRole.ADMIN || role === UserRole.TUTOR || role === UserRole.STUDENT || role === UserRole.PARENT || role === UserRole.ASSISTED ? role : null;
}

function readableAuthError(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("too many requests") || normalized.includes("rate limit") || normalized.includes("rate_limit")) return "Se alcanzó temporalmente el límite de registros. Espera unos minutos e inténtalo de nuevo.";
  if (normalized.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (normalized.includes("user already registered")) return "Este correo ya está registrado.";
  if (normalized.includes("password")) return "La contraseña no cumple los requisitos de Supabase.";
  return "No fue posible completar la operación. Intenta nuevamente.";
}
