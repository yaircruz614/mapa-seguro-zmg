"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Copy, HeartPulse, KeyRound, LockKeyhole, LogOut, MapPin, ShieldCheck, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { createClient } from "@/lib/supabase/client";
import LocationSharingPanel from "@/components/location/LocationSharingPanel";
import GuardianDestinationsPanel from "@/components/location/GuardianDestinationsPanel";
import SafetyAlertButtonPanel from "@/components/location/SafetyAlertButtonPanel";
import ProfileEditControls from "@/components/profile/ProfileEditControls";
import { generateDependentLinkCodeAction } from "@/app/parent/actions";
import {
  saveOwnDependentProfileForSession,
  type DependentLinkCodeData,
  type DependentSupabaseClient,
  type ProfileConfirmationStatus,
} from "@/lib/dependents";
import { getProfileSaveConfirmationError, isProfileSaveConfirmed } from "@/lib/profile-edit";

type StudentForm = {
  fullName: string;
  preferredName: string;
  birthDate: string;
  city: string;
  contactPhone: string;
  bloodType: string;
  allergies: string;
  medications: string;
  medicalConditions: string;
  supportNeeds: string;
  emergencyNotes: string;
};

type Relationship = {
  relationship: string;
  status: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED";
};

const emptyForm: StudentForm = {
  fullName: "",
  preferredName: "",
  birthDate: "",
  city: "",
  contactPhone: "",
  bloodType: "",
  allergies: "",
  medications: "",
  medicalConditions: "",
  supportNeeds: "",
  emergencyNotes: "",
};

export default function StudentProfileDashboard() {
  const { user, signOut } = useAuth();
  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [savedForm, setSavedForm] = useState<StudentForm>(emptyForm);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [confirmSaveWord, setConfirmSaveWord] = useState("");
  const [profileStatus, setProfileStatus] = useState<ProfileConfirmationStatus>("INCOMPLETE");
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [linkCodeData, setLinkCodeData] = useState<DependentLinkCodeData | null>(null);
  const [isGeneratingCode, setIsGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isEditingRef = useRef(false);

  useEffect(() => {
    isEditingRef.current = isEditingProfile;
  }, [isEditingProfile]);

  const age = useMemo(() => {
    if (!form.birthDate) return null;
    const birthDate = new Date(`${form.birthDate}T00:00:00`);
    if (Number.isNaN(birthDate.getTime())) return null;
    const today = new Date();
    let years = today.getFullYear() - birthDate.getFullYear();
    const birthdayPassed = today.getMonth() > birthDate.getMonth()
      || (today.getMonth() === birthDate.getMonth() && today.getDate() >= birthDate.getDate());
    if (!birthdayPassed) years -= 1;
    return years >= 0 && years < 18 ? years : null;
  }, [form.birthDate]);

  useEffect(() => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    const userId = user.id;
    const userName = user.name;

    async function loadProfile() {
      const supabase = createClient();
      const [{ data: profile, error: profileError }, { data: relationships, error: relationshipError }] = await Promise.all([
        supabase.from("student_profiles").select("full_name, preferred_name, birth_date, city, contact_phone, blood_type, allergies, medications, medical_conditions, support_needs, emergency_notes, profile_status").eq("user_id", userId).maybeSingle(),
        supabase.from("guardian_relationships").select("relationship, status").eq("dependent_id", userId).order("created_at", { ascending: false }).limit(1),
      ]);

      if (profileError) setError("No se pudo cargar tu perfil. Intenta nuevamente.");
      if (relationshipError) setError("No se pudo consultar el estado de tu responsable.");
      if (profile) {
        const loadedForm: StudentForm = {
          fullName: profile.full_name ?? userName,
          preferredName: profile.preferred_name ?? "",
          birthDate: profile.birth_date ?? "",
          city: profile.city ?? "",
          contactPhone: profile.contact_phone ?? "",
          bloodType: profile.blood_type ?? "",
          allergies: profile.allergies ?? "",
          medications: profile.medications ?? "",
          medicalConditions: profile.medical_conditions ?? "",
          supportNeeds: profile.support_needs ?? "",
          emergencyNotes: profile.emergency_notes ?? "",
        };
        if (!isEditingRef.current) {
          setForm(loadedForm);
        }
        setSavedForm(loadedForm);
        if (profile.profile_status === "ACTIVE" || profile.profile_status === "PENDING" || profile.profile_status === "INCOMPLETE") {
          setProfileStatus(profile.profile_status);
        }
      }
      const currentRelationship = relationships?.[0];
      setRelationship(
        currentRelationship
          ? { relationship: currentRelationship.relationship, status: currentRelationship.status }
          : null
      );
      setIsLoading(false);
    }

    void loadProfile();
  }, [user, refreshKey]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`student-profile-live-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "student_profiles",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          setRefreshKey((current) => current + 1);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "guardian_relationships",
          filter: `dependent_id=eq.${user.id}`,
        },
        () => {
          setRefreshKey((current) => current + 1);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user]);

  function updateField(field: keyof StudentForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function startEditingProfile() {
    setError(null);
    setMessage(null);
    setConfirmSaveWord("");
    setIsEditingProfile(true);
  }

  function cancelEditingProfile() {
    setForm(savedForm);
    setConfirmSaveWord("");
    setError(null);
    setIsEditingProfile(false);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !isEditingProfile) return;
    if (!isProfileSaveConfirmed(confirmSaveWord)) {
      setError(getProfileSaveConfirmationError());
      return;
    }
    if (age === null && form.birthDate) {
      setError("La fecha de nacimiento debe corresponder a una persona menor de 18 años.");
      return;
    }
    setIsSaving(true);
    setMessage(null);
    setError(null);
    const result = await saveOwnDependentProfileForSession(
      createClient() as unknown as DependentSupabaseClient,
      {
        category: "STUDENT",
        fullName: form.fullName,
        preferredName: form.preferredName,
        birthDate: form.birthDate,
        city: form.city,
        contactPhone: form.contactPhone,
        bloodType: form.bloodType,
        allergies: form.allergies,
        medications: form.medications,
        medicalConditions: form.medicalConditions,
        supportNeeds: form.supportNeeds,
        emergencyNotes: form.emergencyNotes,
      }
    );
    setIsSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setSavedForm(form);
    setConfirmSaveWord("");
    setIsEditingProfile(false);
    setProfileStatus("PENDING");
    setMessage("Tus datos se guardaron y quedaron pendientes de revisión y confirmación por tu padre, madre o tutor responsable.");
  }

  async function handleGenerateLinkCode() {
    if (isGeneratingCode) return;
    setIsGeneratingCode(true);
    setError(null);
    setMessage(null);
    setCopiedCode(false);
    const result = await generateDependentLinkCodeAction();
    setIsGeneratingCode(false);
    if (result.error || !result.data) {
      setError(result.error ?? "No se pudo generar el código de vinculación.");
      return;
    }
    setLinkCodeData(result.data);
  }

  async function copyLinkCode() {
    if (!linkCodeData?.code || !navigator.clipboard) return;
    await navigator.clipboard.writeText(linkCodeData.code);
    setCopiedCode(true);
  }

  async function handleSignOut() {
    await signOut();
    window.location.assign("/");
  }

  if (isLoading) return <main className="flex min-h-dvh items-center justify-center bg-brand-dark text-sm text-gray-400">Cargando tu perfil...</main>;

  const relationshipLabel = relationship?.status === "ACTIVE"
    ? "Responsable vinculado"
    : relationship?.status === "PENDING"
      ? "Vinculación pendiente"
      : "Sin responsable vinculado";

  const statusLabel = profileStatus === "ACTIVE"
    ? "Confirmado por responsable"
    : profileStatus === "PENDING"
      ? "Pendiente de confirmación"
      : "Pendiente de capturar";

  return (
    <main className="min-h-dvh bg-brand-dark px-4 py-5 text-gray-200 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-col gap-4 border-b border-brand-border pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-accent-green">Mi perfil seguro</p>
            <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">Hola, {form.preferredName || form.fullName || user?.name}</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">Aquí puedes capturar tu información permitida. Cuando tu padre, madre o tutor esté vinculado, revisará y confirmará tus datos.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/?view=map" className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"><MapPin size={16} /> Volver al mapa</Link>
            <button type="button" onClick={() => void handleSignOut()} className="inline-flex items-center gap-2 rounded-lg border border-brand-border px-3 py-2 text-sm text-gray-300 hover:border-accent-red hover:text-accent-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-red"><LogOut size={16} /> Salir</button>
          </div>
        </header>

        {(message || error) && <p role={error ? "alert" : "status"} className={`mt-5 rounded-xl border px-4 py-3 text-sm ${error ? "border-accent-red/30 bg-accent-red/10 text-accent-red" : "border-accent-green/30 bg-accent-green/10 text-accent-green"}`}>{error ?? message}</p>}

        <section className="mt-6 grid gap-3 sm:grid-cols-3">
          <StatusCard icon={<ShieldCheck size={18} />} label="Estado del perfil" value={statusLabel} />
          <StatusCard icon={<Users size={18} />} label="Responsable" value={relationshipLabel} />
          <StatusCard icon={<LockKeyhole size={18} />} label="Datos médicos" value={form.allergies || form.medications ? "Registrados" : "Opcional"} />
        </section>

        {(!relationship || relationship.status !== "ACTIVE") && (
          <div className="mt-4 flex gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-accent-yellow" size={18} />
            <div>
              <p className="text-sm font-semibold text-white">{relationshipLabel}</p>
              <p className="mt-1 text-xs leading-5 text-gray-300">Genera un código temporal en la sección de Personas responsables y compártelo con tu padre, madre o tutor legal para vincular tu perfil.</p>
            </div>
          </div>
        )}

        {relationship?.status === "ACTIVE" && profileStatus === "PENDING" && (
          <div className="mt-4 flex gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-accent-yellow" size={18} />
            <div>
              <p className="text-sm font-semibold text-white">Datos pendientes de confirmación</p>
              <p className="mt-1 text-xs leading-5 text-gray-300">Tu persona responsable vinculada revisará y confirmará los datos que guardaste (y podrá corregirlos si hace falta).</p>
            </div>
          </div>
        )}

        <SafetyAlertButtonPanel
          userId={user?.id ?? ""}
          hasActiveResponsible={relationship?.status === "ACTIVE"}
        />

        <form onSubmit={saveProfile} className="mt-6 space-y-5">
          {!isEditingProfile && (
            <ProfileEditControls
              isEditing={false}
              isSaving={isSaving}
              confirmWord={confirmSaveWord}
              onConfirmWordChange={setConfirmSaveWord}
              onStartEdit={startEditingProfile}
              onCancelEdit={cancelEditingProfile}
            />
          )}

          <fieldset disabled={!isEditingProfile || isSaving} className="space-y-5 disabled:opacity-80">
            <section className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
              <SectionHeading icon={<UserRound size={20} />} title="Mi información" detail="Estos datos ayudan a identificarte y son administrados con privacidad." />
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Nombre completo" value={form.fullName} onChange={(value) => updateField("fullName", value)} required />
                <Field label="Nombre preferido" value={form.preferredName} onChange={(value) => updateField("preferredName", value)} />
                <Field label="Fecha de nacimiento" value={form.birthDate} onChange={(value) => updateField("birthDate", value)} type="date" required />
                <div className="rounded-lg border border-brand-border bg-brand-dark/40 px-3 py-3 text-sm"><span className="block text-xs text-gray-500">Edad calculada</span><span className="mt-1 block text-white">{age === null ? "Se calculará con tu fecha" : `${age} años`}</span></div>
                <Field label="Ciudad o zona" value={form.city} onChange={(value) => updateField("city", value)} />
                <Field label="Teléfono permitido (opcional)" value={form.contactPhone} onChange={(value) => updateField("contactPhone", value)} type="tel" />
              </div>
            </section>

            <section className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
              <SectionHeading icon={<HeartPulse size={20} />} title="Salud y necesidades" detail="Esta información es opcional y solo debe completarse si puede ayudar durante una emergencia." />
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <label className="block text-sm text-gray-300"><span className="mb-2 block">Tipo de sangre</span><select value={form.bloodType} onChange={(event) => updateField("bloodType", event.target.value)} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none focus:border-accent-green disabled:cursor-not-allowed"><option value="">No especificado</option><option>A+</option><option>A-</option><option>B+</option><option>B-</option><option>AB+</option><option>AB-</option><option>O+</option><option>O-</option></select></label>
                <TextArea label="Alergias" value={form.allergies} onChange={(value) => updateField("allergies", value)} placeholder="Indica alergias importantes o escribe “Ninguna conocida”" />
                <TextArea label="Medicamentos importantes" value={form.medications} onChange={(value) => updateField("medications", value)} />
                <TextArea label="Condiciones médicas relevantes" value={form.medicalConditions} onChange={(value) => updateField("medicalConditions", value)} />
                <TextArea label="Necesidades de apoyo" value={form.supportNeeds} onChange={(value) => updateField("supportNeeds", value)} />
                <TextArea label="Indicaciones para una emergencia" value={form.emergencyNotes} onChange={(value) => updateField("emergencyNotes", value)} />
              </div>
            </section>
          </fieldset>

          {isEditingProfile && (
            <ProfileEditControls
              isEditing={true}
              isSaving={isSaving}
              confirmWord={confirmSaveWord}
              onConfirmWordChange={setConfirmSaveWord}
              onStartEdit={startEditingProfile}
              onCancelEdit={cancelEditingProfile}
              saveLabel="Guardar perfil"
              helperText="Al guardar, tu responsable deberá confirmar la información actualizada."
            />
          )}

          <section className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
            <SectionHeading icon={<Users size={20} />} title="Personas responsables" detail="Solo las personas autorizadas pueden consultar y confirmar información protegida." />
            <div className="mt-5 rounded-xl border border-brand-border bg-brand-dark/40 p-4">
              <p className="text-sm font-medium text-white">{relationshipLabel}</p>
              <p className="mt-1 text-xs text-gray-400">
                {relationship?.status === "ACTIVE"
                  ? `Relación registrada: ${relationship.relationship}. Cualquier cambio que guardes será revisado por tu responsable.`
                  : "Comparte un código temporal de un solo uso con tu padre, madre o tutor legal para que vincule y confirme tu perfil desde su consola."}
              </p>

              {relationship?.status !== "ACTIVE" && (
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={isGeneratingCode}
                    onClick={() => void handleGenerateLinkCode()}
                    className="inline-flex items-center gap-2 rounded-lg border border-accent-green/50 px-3.5 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:opacity-50"
                  >
                    <KeyRound size={15} />
                    {isGeneratingCode ? "Generando código..." : linkCodeData ? "Generar nuevo código" : "Generar código de vinculación"}
                  </button>

                  {linkCodeData && (
                    <div className="mt-3 rounded-lg border border-accent-green/30 bg-accent-green/10 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="block text-[11px] uppercase tracking-wider text-gray-400">Código temporal (uso único)</span>
                          <strong className="mt-0.5 block font-mono text-xl tracking-[0.18em] text-white">{linkCodeData.code}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyLinkCode()}
                          className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-panel px-2.5 py-1.5 text-xs text-gray-300 hover:text-white"
                        >
                          <Copy size={13} /> {copiedCode ? "Copiado" : "Copiar"}
                        </button>
                      </div>
                      <p className="mt-2 text-[11px] text-gray-400">
                        Válido hasta las {new Date(linkCodeData.expiresAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}. No lo compartas con desconocidos.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
            <SectionHeading icon={<LockKeyhole size={20} />} title="Privacidad y seguridad" detail="Puedes consultar el estado; los permisos sensibles requieren autorización del responsable." />
            <div className="mt-5 grid gap-3 sm:grid-cols-2"><InfoRow title="Ubicación" detail={relationship?.status === "ACTIVE" ? "Se mostrará solo con autorización explícita." : "Pendiente de vinculación."} /><InfoRow title="Alertas y ayuda" detail="Las instrucciones importantes aparecerán aquí cuando estén disponibles." /></div>
            <div className="mt-6">
              <GuardianDestinationsPanel dependentId={user?.id ?? ""} />
            </div>
            <LocationSharingPanel userId={user?.id ?? ""} />
          </section>
        </form>
      </div>
    </main>
  );
}

function Field({ label, value, onChange, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) {
  return <label className="block text-sm text-gray-300"><span className="mb-2 block">{label}{required && <span className="ml-1 text-accent-green" aria-hidden="true">*</span>}</span><input required={required} type={type} value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green" /></label>;
}

function TextArea({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) {
  return <label className="block text-sm text-gray-300"><span className="mb-2 block">{label}</span><textarea value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={3} className="w-full resize-y rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green" /></label>;
}

function SectionHeading({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return <div className="flex items-start gap-3"><span className="mt-0.5 text-accent-green">{icon}</span><div><h2 className="font-display text-2xl text-white">{title}</h2><p className="mt-1 text-sm leading-5 text-gray-400">{detail}</p></div></div>;
}

function StatusCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <article className="rounded-xl border border-brand-border bg-brand-panel p-4"><span className="text-accent-green">{icon}</span><p className="mt-3 text-xs text-gray-500">{label}</p><p className="mt-1 text-sm font-semibold text-white">{value}</p></article>;
}

function InfoRow({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-xl border border-brand-border bg-brand-dark/40 p-4"><p className="text-sm font-medium text-white">{title}</p><p className="mt-1 text-xs leading-5 text-gray-400">{detail}</p></div>;
}
