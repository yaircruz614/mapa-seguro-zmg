"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Copy, HeartHandshake, KeyRound, LogOut, MapPin, ShieldCheck } from "lucide-react";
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

type AssistedForm = {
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
  communicationPreferences: string[];
  accessibilityNeeds: string[];
  mobilityNeeds: string[];
  orientationNotes: string;
};

type Relationship = {
  relationship: string;
  status: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED";
};

const emptyForm: AssistedForm = {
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
  communicationPreferences: [],
  accessibilityNeeds: [],
  mobilityNeeds: [],
  orientationNotes: "",
};

const communicationOptions = [
  ["written", "Prefiero comunicación escrita"],
  ["spoken", "Prefiero comunicación verbal"],
  ["call", "Prefiero llamadas telefónicas"],
  ["simple", "Necesito instrucciones sencillas"],
  ["time", "Necesito más tiempo para responder"],
];
const accessibilityOptions = [
  ["visual", "Apoyo visual"],
  ["auditory", "Apoyo auditivo"],
  ["mobility", "Apoyo para moverme"],
  ["speech", "Apoyo para comunicarme"],
  ["screen-reader", "Uso lector de pantalla"],
  ["large-controls", "Necesito controles grandes"],
];
const mobilityOptions = [
  ["wheelchair", "Uso silla de ruedas"],
  ["cane", "Uso bastón o andadera"],
  ["stairs", "Tengo dificultad con escaleras"],
  ["accessible-routes", "Necesito rutas accesibles"],
  ["accompaniment", "Necesito acompañamiento"],
  ["orientation", "Puedo desorientarme"],
];

export default function AssistedProfileDashboard() {
  const { user, signOut } = useAuth();
  const [form, setForm] = useState<AssistedForm>(emptyForm);
  const [savedForm, setSavedForm] = useState<AssistedForm>(emptyForm);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [confirmSaveWord, setConfirmSaveWord] = useState("");
  const [status, setStatus] = useState<ProfileConfirmationStatus>("INCOMPLETE");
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

  useEffect(() => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    const userId = user.id;
    const userName = user.name;

    async function loadProfile() {
      const supabase = createClient();
      const [{ data, error: loadError }, { data: relationships }] = await Promise.all([
        supabase
          .from("assisted_profiles")
          .select("full_name, preferred_name, birth_date, city, contact_phone, blood_type, allergies, medications, medical_conditions, support_needs, emergency_notes, communication_preferences, accessibility_needs, mobility_needs, orientation_notes, profile_status")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("guardian_relationships")
          .select("relationship, status")
          .eq("dependent_id", userId)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);

      if (loadError) {
        setError("No se pudo cargar tu información. Verifica que el perfil ASSISTED esté configurado en Supabase.");
      } else if (data) {
        const loadedForm: AssistedForm = {
          fullName: data.full_name ?? userName,
          preferredName: data.preferred_name ?? "",
          birthDate: data.birth_date ?? "",
          city: data.city ?? "",
          contactPhone: data.contact_phone ?? "",
          bloodType: data.blood_type ?? "",
          allergies: data.allergies ?? "",
          medications: data.medications ?? "",
          medicalConditions: data.medical_conditions ?? "",
          supportNeeds: data.support_needs ?? "",
          emergencyNotes: data.emergency_notes ?? "",
          communicationPreferences: getStringArray(data.communication_preferences),
          accessibilityNeeds: getStringArray(data.accessibility_needs),
          mobilityNeeds: getStringArray(data.mobility_needs),
          orientationNotes: data.orientation_notes ?? "",
        };
        if (!isEditingRef.current) {
          setForm(loadedForm);
        }
        setSavedForm(loadedForm);
        setStatus(data.profile_status ?? "INCOMPLETE");
      } else {
        const fallbackForm: AssistedForm = { ...emptyForm, fullName: userName };
        if (!isEditingRef.current) {
          setForm(fallbackForm);
        }
        setSavedForm(fallbackForm);
      }
      const currentRel = relationships?.[0];
      setRelationship(
        currentRel
          ? { relationship: currentRel.relationship, status: currentRel.status }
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
      .channel(`assisted-profile-live-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assisted_profiles",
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

  const age = useMemo(() => calculateAge(form.birthDate), [form.birthDate]);
  const displayName = form.preferredName.trim() || form.fullName.trim() || user?.name || "tu perfil";

  function updateField(field: keyof AssistedForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function toggleOption(field: "communicationPreferences" | "accessibilityNeeds" | "mobilityNeeds", value: string) {
    setForm((current) => ({
      ...current,
      [field]: current[field].includes(value) ? current[field].filter((item) => item !== value) : [...current[field], value],
    }));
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
    if (!form.fullName.trim()) {
      setError("Escribe tu nombre completo para guardar el perfil.");
      return;
    }
    if (form.birthDate && new Date(`${form.birthDate}T00:00:00`) > new Date()) {
      setError("La fecha de nacimiento no puede estar en el futuro.");
      return;
    }

    setIsSaving(true);
    setMessage(null);
    setError(null);
    const result = await saveOwnDependentProfileForSession(
      createClient() as unknown as DependentSupabaseClient,
      {
        category: "ASSISTED",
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
        communicationPreferences: form.communicationPreferences,
        accessibilityNeeds: form.accessibilityNeeds,
        mobilityNeeds: form.mobilityNeeds,
        orientationNotes: form.orientationNotes,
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
    setStatus("PENDING");
    setMessage("Tu información se guardó y quedó pendiente de revisión y confirmación por tu persona responsable.");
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

  if (!user?.id || isLoading) return <main className="flex min-h-dvh items-center justify-center bg-brand-dark text-sm text-gray-400">Cargando tu perfil...</main>;

  const statusText = status === "ACTIVE"
    ? "Confirmado por responsable"
    : status === "PENDING"
      ? "Pendiente de confirmación"
      : "Información pendiente";

  return (
    <main className="min-h-dvh bg-brand-dark px-4 py-5 text-gray-200 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-col gap-4 border-b border-brand-border pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-accent-green">Perfil de apoyo</p>
            <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">Tu seguridad, paso a paso</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">Administra la información que puede ayudar a tus responsables a apoyarte. Cuando guardes cambios, tu persona responsable los revisará y confirmará.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/?view=map" className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-emerald-300"><MapPin size={16} /> Volver al mapa</Link>
            <button type="button" onClick={() => void handleSignOut()} className="inline-flex items-center gap-2 rounded-lg border border-brand-border px-3 py-2 text-sm text-gray-300 hover:border-accent-red hover:text-accent-red"><LogOut size={16} /> Salir</button>
          </div>
        </header>

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          <Summary icon={<HeartHandshake size={18} />} label="Hola" value={displayName} />
          <Summary icon={<ShieldCheck size={18} />} label="Estado del perfil" value={statusText} />
          <Summary icon={<MapPin size={18} />} label="Privacidad" value="La ubicación no se comparte por defecto" />
        </section>

        {status === "PENDING" && (
          <div className="mt-4 flex gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4">
            <AlertTriangle className="mt-0.5 shrink-0 text-accent-yellow" size={18} />
            <div>
              <p className="text-sm font-semibold text-white">Datos pendientes de confirmación</p>
              <p className="mt-1 text-xs leading-5 text-gray-300">
                {relationship?.status === "ACTIVE"
                  ? "Tu persona responsable vinculada revisará y confirmará los datos capturados (y podrá ajustarlos si es necesario)."
                  : "Genera un código de vinculación abajo y compártelo con tu padre, madre o tutor responsable para que confirme tu perfil."}
              </p>
            </div>
          </div>
        )}

        {(message || error) && <p role={error ? "alert" : "status"} className={`mt-4 rounded-lg border px-4 py-3 text-sm ${error ? "border-accent-red/30 bg-accent-red/10 text-accent-red" : "border-accent-green/30 bg-accent-green/10 text-accent-green"}`}>{error ?? message}</p>}

        <SafetyAlertButtonPanel
          userId={user.id}
          hasActiveResponsible={relationship?.status === "ACTIVE"}
        />

        <form onSubmit={(event) => void saveProfile(event)} className="mt-6 space-y-5">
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
            <Section title="Mi información" description="Datos básicos para identificarte y contactarte.">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nombre completo" value={form.fullName} onChange={(value) => updateField("fullName", value)} required />
                <Field label="Nombre preferido" value={form.preferredName} onChange={(value) => updateField("preferredName", value)} />
                <Field label="Fecha de nacimiento" type="date" value={form.birthDate} onChange={(value) => updateField("birthDate", value)} />
                <Field label="Edad calculada" value={age === null ? "Se calculará al indicar la fecha" : `${age} años`} onChange={() => undefined} disabled />
                <Field label="Ciudad o zona" value={form.city} onChange={(value) => updateField("city", value)} />
                <Field label="Teléfono de contacto" type="tel" value={form.contactPhone} onChange={(value) => updateField("contactPhone", value)} />
              </div>
            </Section>

            <Section title="Salud y necesidades" description="Comparte solo lo necesario para recibir apoyo en una emergencia.">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm text-gray-300">
                  <span className="mb-1.5 block">Tipo de sangre</span>
                  <select value={form.bloodType} onChange={(event) => updateField("bloodType", event.target.value)} className="min-h-11 w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-2 text-sm text-white outline-none focus:border-accent-green disabled:cursor-not-allowed">
                    <option value="">No especificado</option>
                    <option value="A+">A+</option>
                    <option value="A-">A-</option>
                    <option value="B+">B+</option>
                    <option value="B-">B-</option>
                    <option value="AB+">AB+</option>
                    <option value="AB-">AB-</option>
                    <option value="O+">O+</option>
                    <option value="O-">O-</option>
                  </select>
                </label>
                <TextArea label="Alergias" value={form.allergies} onChange={(value) => updateField("allergies", value)} />
                <TextArea label="Medicamentos importantes" value={form.medications} onChange={(value) => updateField("medications", value)} />
                <TextArea label="Condiciones relevantes" value={form.medicalConditions} onChange={(value) => updateField("medicalConditions", value)} />
                <TextArea label="Necesidades de apoyo" value={form.supportNeeds} onChange={(value) => updateField("supportNeeds", value)} />
                <TextArea label="Notas para una emergencia" value={form.emergencyNotes} onChange={(value) => updateField("emergencyNotes", value)} />
              </div>
              <p className="mt-3 text-xs leading-5 text-gray-500">Esta información es sensible y solo debe estar disponible para responsables autorizados mediante las políticas de seguridad.</p>
            </Section>

            <Section title="Comunicación y accesibilidad" description="Elige las formas de apoyo que te resultan más cómodas.">
              <OptionGroup title="Preferencias de comunicación" options={communicationOptions} selected={form.communicationPreferences} onToggle={(value) => toggleOption("communicationPreferences", value)} />
              <OptionGroup title="Necesidades de accesibilidad" options={accessibilityOptions} selected={form.accessibilityNeeds} onToggle={(value) => toggleOption("accessibilityNeeds", value)} />
            </Section>

            <Section title="Movilidad y orientación" description="Estas opciones ayudan a tus responsables a apoyarte mejor.">
              <OptionGroup title="Apoyos que pueden ser útiles" options={mobilityOptions} selected={form.mobilityNeeds} onToggle={(value) => toggleOption("mobilityNeeds", value)} />
              <TextArea label="Indicaciones adicionales" value={form.orientationNotes} onChange={(value) => updateField("orientationNotes", value)} />
            </Section>
          </fieldset>

          {isEditingProfile && (
            <ProfileEditControls
              isEditing={true}
              isSaving={isSaving}
              confirmWord={confirmSaveWord}
              onConfirmWordChange={setConfirmSaveWord}
              onStartEdit={startEditingProfile}
              onCancelEdit={cancelEditingProfile}
              saveLabel="Guardar información"
              helperText="Al guardar, tu persona responsable deberá confirmar los datos actualizados."
            />
          )}
        </form>

        <section className="mt-8 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
          <h2 className="font-display text-2xl text-white">Vinculación con persona responsable</h2>
          <p className="mt-1 text-sm leading-6 text-gray-400">
            {relationship?.status === "ACTIVE"
              ? `Tu perfil está vinculado activamente (${relationship.relationship}). Tu responsable puede revisar y actualizar esta información.`
              : "Genera un código temporal de un solo uso para que tu padre, madre, tutor o cuidador responsable vincule tu cuenta y confirme tus datos."}
          </p>
          {relationship?.status !== "ACTIVE" && (
            <div className="mt-4">
              <button
                type="button"
                disabled={isGeneratingCode}
                onClick={() => void handleGenerateLinkCode()}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-accent-green/50 px-4 py-2.5 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:opacity-50"
              >
                <KeyRound size={15} />
                {isGeneratingCode ? "Generando código..." : linkCodeData ? "Generar nuevo código" : "Generar código de vinculación"}
              </button>
              {linkCodeData && (
                <div className="mt-3 rounded-xl border border-accent-green/30 bg-accent-green/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-gray-400">Código temporal (uso único)</span>
                      <strong className="mt-0.5 block font-mono text-xl tracking-[0.18em] text-white">{linkCodeData.code}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyLinkCode()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-brand-border bg-brand-panel px-3 py-1.5 text-xs text-gray-300 hover:text-white"
                    >
                      <Copy size={13} /> {copiedCode ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-gray-400">
                    Válido hasta las {new Date(linkCodeData.expiresAt).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}. Compártelo solo con tu persona responsable.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        <GuardianDestinationsPanel dependentId={user.id} />

        <section className="mt-6 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
          <div className="flex gap-3"><ShieldCheck className="mt-0.5 text-accent-green" size={20} /><div><h2 className="font-display text-2xl text-white">Ubicación y apoyo</h2><p className="mt-1 text-sm leading-6 text-gray-400">Tu ubicación solo se comparte con responsables autorizados. Puedes pausarla cuando el permiso esté activo.</p></div></div>
          <LocationSharingPanel userId={user.id} />
        </section>
      </div>
    </main>
  );
}

function getStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function calculateAge(birthDate: string): number | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(birth.getTime()) || birth > new Date()) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
  return age;
}

function Summary({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-brand-border bg-brand-panel p-4"><div className="flex items-center gap-2 text-accent-green">{icon}<span className="text-xs uppercase tracking-wide text-gray-500">{label}</span></div><p className="mt-2 text-sm text-white">{value}</p></div>;
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8"><h2 className="font-display text-2xl text-white">{title}</h2><p className="mt-1 text-sm leading-6 text-gray-400">{description}</p><div className="mt-5">{children}</div></section>;
}

function Field({ label, value, onChange, type = "text", required = false, disabled = false, placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; disabled?: boolean; placeholder?: string }) {
  return <label className="block text-sm text-gray-300"><span className="mb-1.5 block">{label}{required && <span className="text-accent-green"> *</span>}</span><input type={type} required={required} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-h-11 w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-2 text-sm text-white outline-none focus:border-accent-green disabled:cursor-not-allowed disabled:text-gray-500" /></label>;
}

function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="block text-sm text-gray-300"><span className="mb-1.5 block">{label}</span><textarea rows={3} value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-2 text-sm text-white outline-none focus:border-accent-green" /></label>;
}

function OptionGroup({ title, options, selected, onToggle }: { title: string; options: string[][]; selected: string[]; onToggle: (value: string) => void }) {
  return <fieldset className="mb-5 last:mb-0"><legend className="mb-3 text-sm font-medium text-gray-300">{title}</legend><div className="grid gap-2 sm:grid-cols-2">{options.map(([value, label]) => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-brand-border px-3 py-2 text-sm text-gray-300 hover:border-accent-green/60"><input type="checkbox" checked={selected.includes(value)} onChange={() => onToggle(value)} className="h-4 w-4 accent-emerald-400" />{label}</label>)}</div></fieldset>;
}
