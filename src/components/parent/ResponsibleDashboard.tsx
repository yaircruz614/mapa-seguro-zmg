"use client";

import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Bell, Check, HeartHandshake, LayoutDashboard, LockKeyhole, LogOut, MapPin, Pencil, Plus, Settings, ShieldCheck, Trash2, UserRound, Users, X } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { createClient } from "@/lib/supabase/client";
import { POI_DATA } from "@/data/poi";

type ProfileForm = {
  fullName: string;
  preferredName: string;
  phone: string;
  relationship: string;
  city: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notificationsEnabled: boolean;
  locationSharingEnabled: boolean;
};

type EmergencyContact = {
  id: string;
  name: string;
  phone: string;
  relationship: string | null;
  priority: number;
};

type DependentLink = {
  id: string;
  dependentId: string;
  relationship: string;
  status: "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED" | "REJECTED" | "EXPIRED";
};

type LocationShare = {
  id: string;
  dependentId: string;
  isEnabled: boolean;
  status: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  lastUpdatedAt: string | null;
};

type GuardianDestination = {
  id: string;
  dependentId: string;
  destinationName: string;
  status: string;
  message: string | null;
  sentAt: string;
};

const emptyProfile: ProfileForm = {
  fullName: "",
  preferredName: "",
  phone: "",
  relationship: "",
  city: "",
  address: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  notificationsEnabled: true,
  locationSharingEnabled: false,
};

export default function ResponsibleDashboard() {
  const { user, signOut } = useAuth();
  const [profile, setProfile] = useState<ProfileForm>(emptyProfile);
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [dependents, setDependents] = useState<DependentLink[]>([]);
  const [locations, setLocations] = useState<LocationShare[]>([]);
  const [destinations, setDestinations] = useState<GuardianDestination[]>([]);
  const [selectedDependentId, setSelectedDependentId] = useState("");
  const [selectedPoiId, setSelectedPoiId] = useState("");
  const [destinationMessage, setDestinationMessage] = useState("");
  const [isSendingDestination, setIsSendingDestination] = useState(false);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactRelationship, setContactRelationship] = useState("");
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [requestingDependentId, setRequestingDependentId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function goToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSignOut() {
    await signOut();
    window.location.assign("/");
  }

  useEffect(() => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    const userId = user.id;
    const userName = user.name;

    async function loadDashboard() {
      const supabase = createClient();
      const [{ data: parentProfile, error: parentProfileError }, { data: emergencyContacts, error: contactsError }, { data: relationshipRows, error: relationshipsError }, { data: locationRows, error: locationsError }, { data: destinationRows, error: destinationsError }] = await Promise.all([
        supabase.from("parent_profiles").select("full_name, preferred_name, phone, relationship, city, address, emergency_contact_name, emergency_contact_phone, notification_preferences, privacy_preferences").eq("user_id", userId).maybeSingle(),
        supabase.from("emergency_contacts").select("id, name, phone, relationship, priority").eq("responsible_id", userId).order("priority", { ascending: true }),
        supabase.from("guardian_relationships").select("id, dependent_id, relationship, status").eq("responsible_id", userId).order("created_at", { ascending: false }),
        supabase.from("location_shares").select("id, dependent_id, is_enabled, status, last_latitude, last_longitude, last_accuracy, last_updated_at").eq("responsible_id", userId),
        supabase.from("guardian_destinations").select("id, dependent_id, destination_name, status, message, sent_at").eq("responsible_id", userId).order("sent_at", { ascending: false }).limit(10),
      ]);

      const loadError = parentProfileError ?? contactsError ?? relationshipsError ?? locationsError ?? destinationsError;
      if (loadError) {
        setError("No se pudo cargar toda la información del panel. Revisa tu conexión o la configuración de Supabase e inténtalo nuevamente.");
        setIsLoading(false);
        return;
      }

      if (parentProfile) {
        const notifications = parentProfile.notification_preferences as { enabled?: boolean } | null;
        const privacy = parentProfile.privacy_preferences as { locationSharing?: boolean } | null;
        setProfile({
          fullName: parentProfile.full_name ?? userName,
          preferredName: parentProfile.preferred_name ?? "",
          phone: parentProfile.phone ?? "",
          relationship: parentProfile.relationship ?? "",
          city: parentProfile.city ?? "",
          address: parentProfile.address ?? "",
          emergencyContactName: parentProfile.emergency_contact_name ?? "",
          emergencyContactPhone: parentProfile.emergency_contact_phone ?? "",
          notificationsEnabled: notifications?.enabled ?? true,
          locationSharingEnabled: privacy?.locationSharing ?? false,
        });
      } else {
        setProfile((current) => ({ ...current, fullName: userName, preferredName: userName }));
      }

      setContacts((emergencyContacts ?? []) as EmergencyContact[]);
      setDependents((relationshipRows ?? []).map((row) => ({ id: row.id, dependentId: row.dependent_id, relationship: row.relationship, status: row.status })) as DependentLink[]);
      setLocations((locationRows ?? []).map((row) => ({ id: row.id, dependentId: row.dependent_id, isEnabled: row.is_enabled, status: row.status, latitude: row.last_latitude, longitude: row.last_longitude, accuracy: row.last_accuracy, lastUpdatedAt: row.last_updated_at })) as LocationShare[]);
      setDestinations((destinationRows ?? []).map((row) => ({ id: row.id, dependentId: row.dependent_id, destinationName: row.destination_name, status: row.status, message: row.message, sentAt: row.sent_at })) as GuardianDestination[]);
      setIsLoading(false);
    }

    void loadDashboard();
  }, [user, refreshKey]);

  useEffect(() => {
    if (!user?.id) return;
    const supabase = createClient();
    const channel = supabase.channel(`responsible-location-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "location_shares", filter: `responsible_id=eq.${user.id}` }, () => {
        setRefreshKey((current) => current + 1);
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setError("La actualización automática de ubicaciones se desconectó. Puedes recargar para consultar el estado más reciente.");
        }
      });
    return () => { void supabase.removeChannel(channel); };
  }, [user]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id) return;
    setIsSaving(true);
    setMessage(null);
    setError(null);
    const supabase = createClient();
    const { error: saveError } = await supabase.from("parent_profiles").upsert({
      user_id: user.id,
      full_name: profile.fullName.trim(),
      preferred_name: profile.preferredName.trim() || null,
      phone: profile.phone.trim() || null,
      relationship: profile.relationship.trim() || null,
      city: profile.city.trim() || null,
      address: profile.address.trim() || null,
      emergency_contact_name: profile.emergencyContactName.trim() || null,
      emergency_contact_phone: profile.emergencyContactPhone.trim() || null,
      notification_preferences: { enabled: profile.notificationsEnabled },
      privacy_preferences: { locationSharing: profile.locationSharingEnabled },
    }, { onConflict: "user_id" });
    setIsSaving(false);
    if (saveError) {
      setError("No se pudo guardar tu perfil. Verifica que la migración del responsable esté aplicada en Supabase.");
      return;
    }
    setMessage("Tu información se guardó correctamente.");
  }

  async function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !contactName.trim() || !contactPhone.trim()) return;
    setError(null);
    const supabase = createClient();
    const contactValues = {
      responsible_id: user.id,
      name: contactName.trim(),
      phone: contactPhone.trim(),
      relationship: contactRelationship.trim() || null,
      priority: editingContactId ? contacts.find((contact) => contact.id === editingContactId)?.priority ?? 1 : contacts.length + 1,
    };
    const { data, error: contactError } = editingContactId
      ? await supabase.from("emergency_contacts").update(contactValues).eq("id", editingContactId).select("id, name, phone, relationship, priority").single()
      : await supabase.from("emergency_contacts").insert(contactValues).select("id, name, phone, relationship, priority").single();
    if (contactError) {
      setError(editingContactId ? "No se pudo actualizar el contacto de emergencia." : "No se pudo agregar el contacto de emergencia.");
      return;
    }
    setContacts((current) => editingContactId ? current.map((contact) => contact.id === editingContactId ? data as EmergencyContact : contact) : [...current, data as EmergencyContact]);
    setContactName("");
    setContactPhone("");
    setContactRelationship("");
    setEditingContactId(null);
  }

  function startEditingContact(contact: EmergencyContact) {
    setEditingContactId(contact.id);
    setContactName(contact.name);
    setContactPhone(contact.phone);
    setContactRelationship(contact.relationship ?? "");
    goToSection("contacts");
  }

  function cancelEditingContact() {
    setEditingContactId(null);
    setContactName("");
    setContactPhone("");
    setContactRelationship("");
  }

  async function removeContact(id: string) {
    const supabase = createClient();
    const { error: removeError } = await supabase.from("emergency_contacts").delete().eq("id", id);
    if (removeError) {
      setError("No se pudo eliminar el contacto.");
      return;
    }
    setContacts((current) => current.filter((contact) => contact.id !== id));
  }

  async function sendDestination(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !selectedDependentId || !selectedPoiId) return;
    const poi = POI_DATA.find((item) => String(item.id) === selectedPoiId);
    if (!poi) return;
    setIsSendingDestination(true);
    setError(null);
    const supabase = createClient();
    const { data, error: destinationError } = await supabase.from("guardian_destinations").insert({
      responsible_id: user.id,
      dependent_id: selectedDependentId,
      poi_id: poi.id,
      destination_name: poi.name,
      latitude: poi.lat,
      longitude: poi.lng,
      message: destinationMessage.trim() || null,
    }).select("id, dependent_id, destination_name, status, message, sent_at").single();
    setIsSendingDestination(false);
    if (destinationError) {
      setError("No se pudo enviar el destino. Verifica la relación y los permisos.");
      return;
    }

    const createdDestination: GuardianDestination = { id: data.id, dependentId: data.dependent_id, destinationName: data.destination_name, status: data.status, message: data.message, sentAt: data.sent_at };
    setDestinations((current) => [createdDestination, ...current]);
    setSelectedPoiId("");
    setDestinationMessage("");
    setMessage("El destino se envió correctamente.");
  }

  async function requestLocationShare(dependentId: string) {
    if (requestingDependentId) return;
    setRequestingDependentId(dependentId);
    setError(null);
    const { data: shareId, error: requestError } = await createClient().rpc("request_location_share", {
      requested_dependent_id: dependentId,
      requested_mode: "CONTINUOUS",
    });
    if (requestError) {
      setRequestingDependentId(null);
      setError("No se pudo solicitar el permiso de ubicación.");
      return;
    }
    setLocations((current) => [...current.filter((location) => location.dependentId !== dependentId), {
      id: shareId as string,
      dependentId,
      isEnabled: false,
      status: "PENDING",
      latitude: null,
      longitude: null,
      accuracy: null,
      lastUpdatedAt: null,
    }]);
    setRequestingDependentId(null);
    setMessage("La solicitud de ubicación quedó pendiente de autorización.");
  }

  if (isLoading) return <main className="flex min-h-dvh items-center justify-center bg-brand-dark text-sm text-gray-400">Cargando tu perfil...</main>;

  return (
    <main className="min-h-dvh bg-brand-dark px-4 py-5 text-gray-200 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <header className="border-b border-brand-border pb-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-accent-green">Panel del responsable</p>
              <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">Hola, {profile.preferredName || profile.fullName || user?.name}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">Gestiona desde aquí la información de las personas que están bajo tu responsabilidad. Tus dependientes no quedarán visibles públicamente.</p>
            </div>
            <Link href="/?view=map" className="inline-flex w-fit items-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green lg:hidden"><MapPin size={16} /> Volver al mapa</Link>
          </div>
        </header>

        <nav aria-label="Navegación del responsable" className="sticky top-0 z-10 mt-5 -mx-1 hidden overflow-x-auto border-b border-brand-border bg-brand-dark/95 px-1 py-2 backdrop-blur lg:block">
          <div className="flex min-w-max items-center gap-1">
            <NavButton icon={<LayoutDashboard size={15} />} label="Resumen" onClick={() => goToSection("summary")} />
            <NavButton icon={<UserRound size={15} />} label="Mi perfil" onClick={() => goToSection("profile")} />
            <NavButton icon={<Users size={15} />} label="Personas a mi cargo" onClick={() => goToSection("dependents")} />
            <NavButton icon={<MapPin size={15} />} label="Ubicaciones" onClick={() => goToSection("locations")} />
            <NavButton icon={<MapPin size={15} />} label="Indicar destino" onClick={() => goToSection("destinations")} />
            <NavButton icon={<Bell size={15} />} label="Contactos" onClick={() => goToSection("contacts")} />
            <NavButton icon={<AlertTriangle size={15} />} label="Alertas" onClick={() => goToSection("alerts")} />
            <NavButton icon={<LockKeyhole size={15} />} label="Privacidad" onClick={() => goToSection("privacy")} />
            <NavButton icon={<Settings size={15} />} label="Configuración" onClick={() => goToSection("settings")} />
            <Link href="/?view=map" className="ml-2 inline-flex items-center gap-2 rounded-lg bg-accent-green px-3 py-2 text-xs font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"><MapPin size={15} /> Volver al mapa</Link>
            <button type="button" onClick={() => void handleSignOut()} className="ml-2 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-400 transition hover:bg-accent-red/10 hover:text-accent-red"><LogOut size={15} /> Cerrar sesión</button>
          </div>
        </nav>
        <div className="mt-5 lg:hidden">
          <label htmlFor="mobile-section" className="sr-only">Ir a una sección</label>
          <select id="mobile-section" defaultValue="summary" onChange={(event) => goToSection(event.target.value)} className="w-full rounded-xl border border-brand-border bg-brand-panel px-3 py-3 text-sm text-white outline-none focus:border-accent-green">
            <option value="summary">Resumen</option>
            <option value="profile">Mi perfil</option>
            <option value="contacts">Contactos de emergencia</option>
            <option value="dependents">Personas a mi cargo</option>
            <option value="locations">Ubicaciones</option>
            <option value="destinations">Destinos</option>
            <option value="alerts">Alertas</option>
            <option value="privacy">Privacidad y permisos</option>
            <option value="settings">Configuración</option>
          </select>
        </div>

        {(message || error) && <div role={error ? "alert" : "status"} className={`mt-6 flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${error ? "border-accent-red/30 bg-accent-red/10 text-accent-red" : "border-accent-green/30 bg-accent-green/10 text-accent-green"}`}><span>{error ?? message}</span>{error && <button type="button" onClick={() => { setError(null); setIsLoading(true); setRefreshKey((current) => current + 1); }} className="w-fit rounded-md border border-current px-3 py-1.5 text-xs font-semibold">Reintentar</button>}</div>}

        <section id="summary" className="mt-7 scroll-mt-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="text-xs font-semibold uppercase tracking-wider text-accent-green">Vista general</p><h2 className="mt-1 font-display text-2xl text-white">Tu estado de seguridad</h2><p className="mt-1 text-sm text-gray-400">Revisa rápidamente lo importante y continúa con una tarea.</p></div>
            <button type="button" onClick={() => goToSection("contacts")} className="inline-flex w-fit items-center gap-2 rounded-lg bg-accent-green px-3 py-2 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"><Plus size={16} /> Agregar contacto</button>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard label="Personas a mi cargo" value={String(dependents.length)} detail={dependents.length ? "Relaciones registradas" : "Aún no hay vínculos"} icon={<Users size={18} />} />
            <SummaryCard label="Contactos de emergencia" value={String(contacts.length)} detail={contacts.length ? "Disponibles para apoyo" : "Conviene agregar uno"} icon={<Bell size={18} />} />
            <SummaryCard label="Estado de la cuenta" value="Activa" detail="Perfil responsable" icon={<ShieldCheck size={18} />} />
            <SummaryCard label="Alertas pendientes" value="0" detail="No hay alertas nuevas" icon={<AlertTriangle size={18} />} />
          </div>
          {!contacts.length && <div className="mt-4 flex flex-col gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold text-white">Agrega un contacto de emergencia</p><p className="mt-1 text-xs text-gray-300">Tener al menos una persona de apoyo facilita actuar ante una situación urgente.</p></div><button type="button" onClick={() => goToSection("contacts")} className="w-fit rounded-lg border border-accent-yellow/50 px-3 py-2 text-xs font-semibold text-accent-yellow hover:bg-accent-yellow/10">Configurar ahora</button></div>}
        </section>

        <div className="mt-8 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
          <form id="profile" onSubmit={saveProfile} className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
            <div className="flex items-start gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-green/10 text-accent-green"><ShieldCheck size={20} /></span><div><h2 className="font-display text-2xl text-white">Mi perfil</h2><p className="mt-1 text-sm text-gray-400">Mantén actualizados tus datos personales y tus preferencias.</p></div></div>
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              <Field label="Nombre completo" value={profile.fullName} onChange={(value) => setProfile({ ...profile, fullName: value })} required />
              <Field label="Nombre preferido" value={profile.preferredName} onChange={(value) => setProfile({ ...profile, preferredName: value })} />
              <Field label="Teléfono" value={profile.phone} onChange={(value) => setProfile({ ...profile, phone: value })} type="tel" />
              <Field label="Relación" value={profile.relationship} onChange={(value) => setProfile({ ...profile, relationship: value })} placeholder="Ej. padre, madre o tutor legal" />
              <Field label="Ciudad o zona" value={profile.city} onChange={(value) => setProfile({ ...profile, city: value })} />
              <Field label="Dirección (opcional)" value={profile.address} onChange={(value) => setProfile({ ...profile, address: value })} />
            </div>
            <div className="mt-7 border-t border-brand-border pt-6"><h3 className="text-sm font-semibold text-white">Preferencias</h3><div className="mt-4 grid gap-3 sm:grid-cols-2"><Toggle label="Recibir alertas" checked={profile.notificationsEnabled} onChange={(checked) => setProfile({ ...profile, notificationsEnabled: checked })} /><Toggle label="Compartir mi ubicación" checked={profile.locationSharingEnabled} onChange={(checked) => setProfile({ ...profile, locationSharingEnabled: checked })} /></div></div>
            <button disabled={isSaving} className="mt-7 inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-green">{isSaving ? "Guardando..." : <><Check size={16} /> Guardar cambios</>}</button>
          </form>

          <section id="dependents" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8"><PanelHeading icon={<Users size={20} />} title="Personas a mi cargo" /><p className="mt-4 text-sm leading-6 text-gray-400">Las relaciones y permisos se muestran solo a responsables autorizados.</p>{dependents.length ? <div className="mt-6 space-y-3">{dependents.map((dependent) => <article key={dependent.id} className="rounded-xl border border-brand-border bg-brand-dark/40 p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-medium text-white">Persona dependiente</p><p className="mt-1 text-xs text-gray-500">{dependent.relationship} · {dependent.status}</p></div><span className="rounded-full border border-accent-green/30 px-2 py-1 text-[10px] text-accent-green">Vinculada</span></div></article>)}</div> : <EmptyState icon={<HeartHandshake size={26} />} title="Aún no hay personas vinculadas" detail="Esta sección está preparada para futuros perfiles de menores y personas que requieren apoyo." />}</section>
        </div>

        <section id="contacts" className="mt-5 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8"><PanelHeading icon={<Bell size={20} />} title="Contactos de emergencia" /><p className="mt-2 text-sm text-gray-400">Personas que pueden ayudarte si una persona a tu cargo necesita atención.</p><form onSubmit={addContact} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]"><input aria-label="Nombre del contacto" value={contactName} onChange={(event) => setContactName(event.target.value)} placeholder="Nombre" required className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green" /><input aria-label="Teléfono del contacto" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} placeholder="Teléfono" required className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green" /><input aria-label="Relación con el contacto" value={contactRelationship} onChange={(event) => setContactRelationship(event.target.value)} placeholder="Relación (opcional)" className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green" /><button className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"><Plus size={16} /> {editingContactId ? "Guardar contacto" : "Agregar contacto"}</button>{editingContactId && <button type="button" onClick={cancelEditingContact} className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-border px-4 py-3 text-sm text-gray-400 hover:text-white"><X size={16} /> Cancelar</button>}</form><div className="mt-5 grid gap-3 md:grid-cols-2">{contacts.map((contact) => <article key={contact.id} className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-dark/40 p-4"><div className="min-w-0"><p className="truncate text-sm font-medium text-white">{contact.name}</p><p className="mt-1 text-xs text-gray-500">{contact.relationship || "Contacto de emergencia"} · {contact.phone}</p></div><div className="flex shrink-0 items-center gap-1"><button type="button" onClick={() => startEditingContact(contact)} aria-label={`Editar a ${contact.name}`} className="rounded-md p-2 text-gray-500 hover:bg-brand-card hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"><Pencil size={16} /></button><button type="button" onClick={() => { if (window.confirm(`¿Eliminar a ${contact.name} de tus contactos de emergencia?`)) void removeContact(contact.id); }} aria-label={`Eliminar a ${contact.name}`} className="rounded-md p-2 text-gray-500 hover:bg-accent-red/10 hover:text-accent-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-red"><Trash2 size={16} /></button></div></article>)}</div>{contacts.length === 0 && <EmptyState icon={<HeartHandshake size={26} />} title="Aún no tienes contactos de emergencia" detail="Agrega al menos una persona de confianza para tener apoyo disponible." />}</section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="locations" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
            <PanelHeading icon={<MapPin size={20} />} title="Ubicaciones de personas a mi cargo" />
            <p className="mt-3 text-xs leading-5 text-gray-500">La ubicación solo se comparte con responsables autorizados y siempre muestra su última actualización.</p>
            {dependents.length ? <div className="mt-5 space-y-3">{dependents.map((dependent) => {
              const location = locations.find((item) => item.dependentId === dependent.dependentId);
              const statusLabel = location?.status === "ACTIVE" && location.isEnabled ? "Compartiendo" : location?.status === "PENDING" ? "Pendiente" : location?.status === "REJECTED" ? "Rechazada" : location?.status === "REVOKED" ? "Revocada" : location?.status === "EXPIRED" ? "Vencida" : location?.status === "PAUSED" ? "Pausada" : "Sin permiso";
              return <article key={dependent.id} className="rounded-xl border border-brand-border bg-brand-dark/40 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div><p className="text-sm font-medium text-white">Persona dependiente</p><p className="mt-1 text-xs text-gray-500">{location?.lastUpdatedAt && location.status === "ACTIVE" ? `Última actualización: ${new Date(location.lastUpdatedAt).toLocaleString("es-MX")}` : "No se muestran coordenadas hasta contar con autorización activa."}</p></div>
                  {location ? <span className={location.status === "ACTIVE" && location.isEnabled ? "text-sm text-accent-green" : "text-sm text-gray-500"}>{statusLabel}</span> : <button type="button" disabled={requestingDependentId === dependent.dependentId || dependent.status !== "ACTIVE"} onClick={() => void requestLocationShare(dependent.dependentId)} className="inline-flex w-fit items-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:cursor-not-allowed disabled:opacity-50"><MapPin size={14} /> {requestingDependentId === dependent.dependentId ? "Solicitando..." : "Solicitar ubicación"}</button>}
                </div>
                {location?.status === "ACTIVE" && location.isEnabled && location.lastUpdatedAt && <Link href={`/?view=map&dependentId=${encodeURIComponent(dependent.dependentId)}&locationShareId=${encodeURIComponent(location.id)}`} className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-accent-green hover:underline"><MapPin size={14} /> Ver en el mapa</Link>}
              </article>;
            })}</div> : <EmptyState title="No hay personas vinculadas" detail="Cuando exista una relación autorizada podrás solicitar su ubicación." />}
          </section>
          <section id="destinations" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8"><PanelHeading icon={<MapPin size={20} />} title="Indicar destino" /><p className="mt-3 text-xs leading-5 text-gray-500">Selecciona una persona vinculada y un punto seguro. La persona recibirá la instrucción y podrá consultar su ruta.</p><form onSubmit={sendDestination} className="mt-5 space-y-3"><select value={selectedDependentId} onChange={(event) => setSelectedDependentId(event.target.value)} disabled={!dependents.length} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none"><option value="">{dependents.length ? "Selecciona una persona" : "No hay personas vinculadas"}</option>{dependents.filter((dependent) => dependent.status === "ACTIVE").map((dependent) => <option key={dependent.dependentId} value={dependent.dependentId}>Persona dependiente · {dependent.relationship}</option>)}</select><select value={selectedPoiId} onChange={(event) => setSelectedPoiId(event.target.value)} disabled={!dependents.length} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none"><option value="">Selecciona un destino seguro</option>{POI_DATA.map((poi) => <option key={poi.id} value={poi.id}>{poi.name}</option>)}</select><textarea value={destinationMessage} onChange={(event) => setDestinationMessage(event.target.value)} disabled={!dependents.length} placeholder="Mensaje opcional" rows={2} className="w-full resize-none rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600" /><button disabled={!dependents.length || !selectedDependentId || !selectedPoiId || isSendingDestination} className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark disabled:cursor-not-allowed disabled:opacity-40"><MapPin size={16} /> {isSendingDestination ? "Enviando..." : "Enviar destino"}</button></form>{destinations.length > 0 && <div className="mt-5 border-t border-brand-border pt-4"><p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Instrucciones recientes</p><div className="mt-3 space-y-2">{destinations.slice(0, 3).map((destination) => <p key={destination.id} className="text-xs text-gray-400">{destination.destinationName} · {destination.status}</p>)}</div></div>}</section>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="alerts" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8"><PanelHeading icon={<AlertTriangle size={20} />} title="Alertas" /><div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-5"><p className="text-sm font-medium text-white">No tienes alertas nuevas</p><p className="mt-1 text-xs leading-5 text-gray-500">Aquí aparecerán alertas de seguridad, solicitudes de ayuda y cambios importantes en tus permisos.</p></div></section>
          <section id="privacy" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8"><PanelHeading icon={<LockKeyhole size={20} />} title="Privacidad y permisos" /><p className="mt-3 text-xs leading-5 text-gray-500">Puedes cambiar estos permisos en cualquier momento. La información de las personas dependientes no será pública.</p><div className="mt-5 space-y-3"><PermissionRow label="Compartir ubicación" detail="Solo se activará cuando exista autorización." /><PermissionRow label="Acceso de otro responsable" detail="Próximamente podrás administrar responsables autorizados." /><PermissionRow label="Información sensible" detail="Se mostrará únicamente cuando sea estrictamente necesario." /></div></section>
        </div>

        <section id="settings" className="mt-5 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8"><PanelHeading icon={<Settings size={20} />} title="Configuración" /><p className="mt-3 text-sm leading-6 text-gray-400">Tu correo de acceso es <span className="text-white">{user?.email ?? "no disponible"}</span>. Las opciones avanzadas estarán disponibles cuando se habiliten los perfiles dependientes.</p><button type="button" onClick={() => void handleSignOut()} className="mt-5 inline-flex items-center gap-2 rounded-lg border border-accent-red/30 px-4 py-3 text-sm text-accent-red transition hover:bg-accent-red/10"><LogOut size={16} /> Cerrar sesión</button></section>

        <section className="mt-5 flex gap-3 rounded-2xl border border-brand-border bg-brand-panel p-5 text-sm text-gray-400"><MapPin className="mt-0.5 shrink-0 text-accent-green" size={18} /><p>Las ubicaciones, rutas y alertas de futuras personas dependientes se mostrarán aquí únicamente con autorización.</p></section>
      </div>
    </main>
  );
}

function Field({ label, value, onChange, placeholder, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: string; required?: boolean }) {
  return <label className="block text-sm text-gray-300"><span className="mb-2 block">{label}{required && <span className="ml-1 text-accent-green" aria-hidden="true">*</span>}</span><input required={required} type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green" /></label>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-brand-border bg-brand-dark/40 px-3 py-3 text-sm text-gray-300"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-5 w-5 accent-accent-green" />{label}</label>;
}

function PanelHeading({ icon, title }: { icon: React.ReactNode; title: string }) {
  return <div className="flex items-center gap-3"><span className="text-accent-green">{icon}</span><h2 className="font-display text-2xl text-white">{title}</h2></div>;
}

function NavButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-gray-400 transition hover:bg-brand-panel hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green">{icon}{label}</button>;
}

function SummaryCard({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: React.ReactNode }) {
  return <article className="rounded-xl border border-brand-border bg-brand-panel p-4"><span className="text-accent-green">{icon}</span><p className="mt-3 text-xs text-gray-500">{label}</p><p className="mt-1 text-xl font-semibold text-white">{value}</p><p className="mt-1 text-[11px] text-gray-600">{detail}</p></article>;
}

function PermissionRow({ label, detail }: { label: string; detail: string }) {
  return <div className="flex gap-3 rounded-lg border border-brand-border bg-brand-dark/40 p-3"><ShieldCheck className="mt-0.5 shrink-0 text-accent-green" size={16} /><div><p className="text-xs font-medium text-white">{label}</p><p className="mt-1 text-[11px] leading-4 text-gray-500">{detail}</p></div></div>;
}

function EmptyState({ icon, title, detail }: { icon?: React.ReactNode; title: string; detail: string }) {
  return <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-5 text-center">{icon && <span className="mx-auto block w-fit text-gray-500">{icon}</span>}<p className="mt-2 text-sm font-medium text-white">{title}</p><p className="mt-1 text-xs leading-5 text-gray-500">{detail}</p></div>;
}
