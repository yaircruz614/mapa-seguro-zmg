"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  ExternalLink,
  HeartHandshake,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { createClient } from "@/lib/supabase/client";
import { POI_DATA } from "@/data/poi";
import { UserRole } from "@/types";
import ProfileEditControls from "@/components/profile/ProfileEditControls";
import { getProfileSaveConfirmationError, isProfileSaveConfirmed } from "@/lib/profile-edit";
import {
  getGuardianDestinationStatusLabel,
  isGuardianDestinationExpired,
  type GuardianDestinationStatus,
} from "@/lib/guardian-destinations";
import {
  countPendingSafetyAlerts,
  getSafetyAlertStatusLabel,
  getSafetyAlertTypeLabel,
  loadSafetyAlertsForSession,
  updateSafetyAlertStatusForSession,
  type SafetyAlertRecord,
  type SafetyAlertSupabaseClient,
} from "@/lib/safety-alerts";
import {
  confirmDependentProfileAction,
  createDependentAction,
  redeemDependentLinkCodeAction,
  updateDependentAction,
} from "@/app/parent/actions";
import {
  ACCESSIBILITY_OPTIONS,
  BLOOD_TYPE_OPTIONS,
  COMMUNICATION_OPTIONS,
  MOBILITY_OPTIONS,
  calculateAgeFromBirthDate,
  createEmptyDependentForm,
  getDependentCategoryLabel,
  isAuthorizedResponsibleRole,
  loadResponsibleDependents,
  normalizeLinkCode,
  validateDependentInput,
  type DependentCategory,
  type DependentFormValues,
  type DependentRecord,
  type DependentSupabaseClient,
  type RelationshipStatus,
} from "@/lib/dependents";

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
  status: GuardianDestinationStatus;
  message: string | null;
  sentAt: string;
  expiresAt?: string | null;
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

const relationshipStatusLabels: Record<RelationshipStatus, string> = {
  ACTIVE: "Vinculación activa",
  PENDING: "Pendiente",
  PAUSED: "Pausada",
  REVOKED: "Revocada",
  REJECTED: "Rechazada",
  EXPIRED: "Vencida",
};

export default function ResponsibleDashboard() {
  const { user, role, isLoading: isAuthLoading, signOut } = useAuth();
  const [profile, setProfile] = useState<ProfileForm>(emptyProfile);
  const [savedProfile, setSavedProfile] = useState<ProfileForm>(emptyProfile);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileConfirmWord, setProfileConfirmWord] = useState("");
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [dependents, setDependents] = useState<DependentRecord[]>([]);
  const [locations, setLocations] = useState<LocationShare[]>([]);
  const [destinations, setDestinations] = useState<GuardianDestination[]>([]);
  const [safetyAlerts, setSafetyAlerts] = useState<SafetyAlertRecord[]>([]);
  const [updatingAlertId, setUpdatingAlertId] = useState<string | null>(null);
  const [alertsMigrationMissing, setAlertsMigrationMissing] = useState(false);
  const [selectedDependentId, setSelectedDependentId] = useState("");
  const [selectedPoiId, setSelectedPoiId] = useState("");
  const [destinationMessage, setDestinationMessage] = useState("");
  const [isSendingDestination, setIsSendingDestination] = useState(false);

  const [isDependentFormOpen, setIsDependentFormOpen] = useState(false);
  const [editingDependentId, setEditingDependentId] = useState<string | null>(null);
  const [dependentForm, setDependentForm] = useState<DependentFormValues>(() => createEmptyDependentForm("STUDENT"));
  const [isSavingDependent, setIsSavingDependent] = useState(false);
  const [dependentError, setDependentError] = useState<string | null>(null);

  const [isLinkCodeOpen, setIsLinkCodeOpen] = useState(false);
  const [linkCode, setLinkCode] = useState("");
  const [linkRelationship, setLinkRelationship] = useState("");
  const [isLinkingByCode, setIsLinkingByCode] = useState(false);
  const [linkCodeError, setLinkCodeError] = useState<string | null>(null);
  const [confirmingDependentId, setConfirmingDependentId] = useState<string | null>(null);

  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactRelationship, setContactRelationship] = useState("");
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [requestingDependentId, setRequestingDependentId] = useState<string | null>(null);
  const [revokingLocationId, setRevokingLocationId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAuthorizedRole = isAuthorizedResponsibleRole(role);

  const calculatedDependentAge = useMemo(
    () => calculateAgeFromBirthDate(dependentForm.birthDate),
    [dependentForm.birthDate]
  );

  const activeDependents = useMemo(
    () => dependents.filter((dependent) => dependent.status === "ACTIVE"),
    [dependents]
  );

  const pendingConfirmationDependents = useMemo(
    () => dependents.filter((dependent) => dependent.requiresConfirmation),
    [dependents]
  );

  const pendingAlertsCount = useMemo(
    () => countPendingSafetyAlerts(safetyAlerts),
    [safetyAlerts]
  );

  const activeSosAlertsCount = useMemo(
    () => safetyAlerts.filter((alert) => alert.status === "ACTIVE").length,
    [safetyAlerts]
  );

  const editingDependent = useMemo(
    () => (editingDependentId ? dependents.find((item) => item.dependentId === editingDependentId) ?? null : null),
    [dependents, editingDependentId]
  );

  const isReviewingPending = Boolean(editingDependent?.requiresConfirmation);

  function goToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSignOut() {
    await signOut();
    window.location.assign("/");
  }

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user?.id || !isAuthorizedRole) {
      setIsLoading(false);
      return;
    }
    const userId = user.id;
    const userName = user.name;

    async function loadDashboard() {
      const supabase = createClient();
      const [
        { data: parentProfile, error: parentProfileError },
        { data: emergencyContacts, error: contactsError },
        dependentsResult,
        { data: locationRows, error: locationsError },
        { data: destinationRows, error: destinationsError },
        safetyAlertsResult,
      ] = await Promise.all([
        supabase
          .from("parent_profiles")
          .select(
            "full_name, preferred_name, phone, relationship, city, address, emergency_contact_name, emergency_contact_phone, notification_preferences, privacy_preferences"
          )
          .eq("user_id", userId)
          .maybeSingle(),
        supabase
          .from("emergency_contacts")
          .select("id, name, phone, relationship, priority")
          .eq("responsible_id", userId)
          .order("priority", { ascending: true }),
        loadResponsibleDependents(supabase as unknown as DependentSupabaseClient, userId),
        supabase
          .from("location_shares")
          .select("id, dependent_id, is_enabled, status, last_latitude, last_longitude, last_accuracy, last_updated_at")
          .eq("responsible_id", userId),
        supabase
          .from("guardian_destinations")
          .select("id, dependent_id, destination_name, status, message, sent_at, expires_at")
          .eq("responsible_id", userId)
          .order("sent_at", { ascending: false })
          .limit(10),
        loadSafetyAlertsForSession(supabase as unknown as SafetyAlertSupabaseClient, { limit: 15 }),
      ]);

      const loadError =
        parentProfileError ??
        contactsError ??
        (dependentsResult.error ? new Error(dependentsResult.error) : null) ??
        locationsError ??
        destinationsError;
      if (loadError) {
        setError(
          "No se pudo cargar toda la información del panel. Revisa tu conexión o que las migraciones de Supabase estén aplicadas e inténtalo nuevamente."
        );
        setIsLoading(false);
        return;
      }

      if (parentProfile) {
        const notifications = parentProfile.notification_preferences as { enabled?: boolean } | null;
        const privacy = parentProfile.privacy_preferences as { locationSharing?: boolean } | null;
        const loadedProfile: ProfileForm = {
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
        };
        setProfile(loadedProfile);
        setSavedProfile(loadedProfile);
      } else {
        const fallbackProfile: ProfileForm = {
          ...emptyProfile,
          fullName: userName,
          preferredName: userName,
          relationship: role === UserRole.TUTOR ? "Tutor legal" : "",
        };
        setProfile(fallbackProfile);
        setSavedProfile(fallbackProfile);
      }

      const loadedDependents = dependentsResult.data ?? [];
      setContacts((emergencyContacts ?? []) as EmergencyContact[]);
      setDependents(loadedDependents);
      setSelectedDependentId((current) => {
        if (current && loadedDependents.some((item) => item.dependentId === current && item.status === "ACTIVE")) {
          return current;
        }
        return loadedDependents.find((item) => item.status === "ACTIVE")?.dependentId ?? "";
      });
      setLocations(
        (locationRows ?? []).map((row) => ({
          id: row.id,
          dependentId: row.dependent_id,
          isEnabled: row.is_enabled,
          status: row.status,
          latitude: row.last_latitude,
          longitude: row.last_longitude,
          accuracy: row.last_accuracy,
          lastUpdatedAt: row.last_updated_at,
        })) as LocationShare[]
      );
      setDestinations(
        (destinationRows ?? []).map((row) => ({
          id: row.id,
          dependentId: row.dependent_id,
          destinationName: row.destination_name,
          status: (row.status ?? "PENDING") as GuardianDestinationStatus,
          message: row.message,
          sentAt: row.sent_at,
          expiresAt: row.expires_at,
        })) as GuardianDestination[]
      );
      if (safetyAlertsResult.error) {
        if (/safety_alerts|42P01|schema cache/i.test(safetyAlertsResult.error)) {
          setAlertsMigrationMissing(true);
        }
        setSafetyAlerts([]);
      } else {
        setAlertsMigrationMissing(false);
        setSafetyAlerts(safetyAlertsResult.data ?? []);
      }
      setIsLoading(false);
    }

    void loadDashboard();
  }, [user, role, isAuthLoading, isAuthorizedRole, refreshKey]);

  useEffect(() => {
    if (!user?.id || !isAuthorizedRole) return;
    const supabase = createClient();
    const refreshDashboard = () => {
      setRefreshKey((current) => current + 1);
    };
    const channel = supabase
      .channel(`responsible-live-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "location_shares", filter: `responsible_id=eq.${user.id}` },
        refreshDashboard
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "guardian_destinations", filter: `responsible_id=eq.${user.id}` },
        refreshDashboard
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "guardian_relationships", filter: `responsible_id=eq.${user.id}` },
        refreshDashboard
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "safety_alerts" },
        refreshDashboard
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "student_profiles" },
        refreshDashboard
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "assisted_profiles" },
        refreshDashboard
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setError("La sincronización en tiempo real se desconectó temporalmente. Puedes recargar para consultar el estado más reciente.");
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, isAuthorizedRole]);

  async function handleSafetyAlertTransition(
    alertId: string,
    nextStatus: "ACKNOWLEDGED" | "RESOLVED"
  ) {
    if (updatingAlertId || !isAuthorizedRole) return;
    setUpdatingAlertId(alertId);
    setError(null);
    setMessage(null);

    const supabase = createClient() as unknown as SafetyAlertSupabaseClient;
    const result = await updateSafetyAlertStatusForSession(
      supabase,
      alertId,
      nextStatus
    );
    setUpdatingAlertId(null);

    if (result.error) {
      setError(result.error);
      return;
    }

    setRefreshKey((current) => current + 1);
    setMessage(
      nextStatus === "ACKNOWLEDGED"
        ? "La alerta quedó marcada como en atención. La persona dependiente ya puede verlo en su pantalla."
        : "La alerta quedó marcada como atendida y resuelta."
    );
  }

  function openNewDependentForm(category: DependentCategory = "STUDENT") {
    const defaultRelationship =
      profile.relationship.trim() || (role === UserRole.TUTOR ? "Tutor legal" : "");
    setIsLinkCodeOpen(false);
    setLinkCodeError(null);
    setEditingDependentId(null);
    setDependentForm(createEmptyDependentForm(category, defaultRelationship));
    setDependentError(null);
    setIsDependentFormOpen(true);
    setTimeout(() => goToSection("dependents"), 50);
  }

  function openLinkCodeForm() {
    const defaultRelationship =
      profile.relationship.trim() || (role === UserRole.TUTOR ? "Tutor legal" : "");
    setIsDependentFormOpen(false);
    setEditingDependentId(null);
    setDependentError(null);
    setLinkCode("");
    setLinkRelationship((current) => current || defaultRelationship);
    setLinkCodeError(null);
    setIsLinkCodeOpen(true);
    setTimeout(() => goToSection("dependents"), 50);
  }

  function startEditingDependent(dependent: DependentRecord) {
    if (dependent.status !== "ACTIVE" || !dependent.category) return;
    setIsLinkCodeOpen(false);
    setLinkCodeError(null);
    setEditingDependentId(dependent.dependentId);
    setDependentForm({
      category: dependent.category,
      fullName: dependent.fullName,
      preferredName: dependent.preferredName,
      relationship: dependent.relationship,
      birthDate: dependent.birthDate,
      city: dependent.city,
      contactPhone: dependent.contactPhone,
      bloodType: dependent.bloodType,
      allergies: dependent.allergies,
      medications: dependent.medications,
      medicalConditions: dependent.medicalConditions,
      supportNeeds: dependent.supportNeeds,
      emergencyNotes: dependent.emergencyNotes,
      educationLevel: dependent.educationLevel,
      communicationPreferences: dependent.communicationPreferences,
      accessibilityNeeds: dependent.accessibilityNeeds,
      mobilityNeeds: dependent.mobilityNeeds,
      orientationNotes: dependent.orientationNotes,
    });
    setDependentError(null);
    setIsDependentFormOpen(true);
    setTimeout(() => goToSection("dependents"), 50);
  }

  function closeDependentForm() {
    if (isSavingDependent) return;
    setIsDependentFormOpen(false);
    setEditingDependentId(null);
    setDependentError(null);
  }

  function updateDependentField<K extends keyof DependentFormValues>(
    field: K,
    value: DependentFormValues[K]
  ) {
    setDependentForm((current) => ({ ...current, [field]: value }));
  }

  function toggleDependentOption(
    field: "communicationPreferences" | "accessibilityNeeds" | "mobilityNeeds",
    value: string
  ) {
    setDependentForm((current) => ({
      ...current,
      [field]: current[field].includes(value)
        ? current[field].filter((item) => item !== value)
        : [...current[field], value],
    }));
  }

  async function saveDependent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !isAuthorizedRole || isSavingDependent) return;

    setDependentError(null);
    setMessage(null);
    setError(null);

    const validation = validateDependentInput(dependentForm);
    if (!validation.valid) {
      setDependentError(validation.error);
      return;
    }

    setIsSavingDependent(true);
    const actionResult = editingDependentId
      ? await updateDependentAction(editingDependentId, dependentForm)
      : await createDependentAction(dependentForm);

    if (actionResult.error || !actionResult.data) {
      setIsSavingDependent(false);
      setDependentError(
        actionResult.error ?? "No se pudo guardar el perfil dependiente. Inténtalo nuevamente."
      );
      return;
    }

    const savedDependentId = actionResult.data.dependentId;
    const savedName = validation.normalized.preferredName || validation.normalized.fullName;
    const wasEditing = Boolean(editingDependentId);
    const wasReviewingPending = isReviewingPending;

    const reloaded = await loadResponsibleDependents(
      createClient() as unknown as DependentSupabaseClient,
      user.id
    );
    setIsSavingDependent(false);

    if (reloaded.error || !reloaded.data) {
      setRefreshKey((current) => current + 1);
    } else {
      setDependents(reloaded.data);
    }

    setSelectedDependentId(savedDependentId);
    setIsDependentFormOpen(false);
    setEditingDependentId(null);
    setDependentForm(createEmptyDependentForm("STUDENT", profile.relationship.trim()));
    setMessage(
      wasReviewingPending
        ? `Los datos de ${savedName} fueron revisados, actualizados y confirmados.`
        : wasEditing
          ? `La información de ${savedName} se actualizó correctamente.`
          : `El perfil de ${savedName} quedó registrado y vinculado a tu cuenta.`
    );
  }

  async function redeemLinkCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !isAuthorizedRole || isLinkingByCode) return;

    setLinkCodeError(null);
    setMessage(null);
    setError(null);

    if (normalizeLinkCode(linkCode).length !== 8) {
      setLinkCodeError("Ingresa un código de vinculación válido de 8 caracteres.");
      return;
    }
    if (!linkRelationship.trim()) {
      setLinkCodeError("Indica tu vínculo o parentesco con la persona dependiente.");
      return;
    }

    setIsLinkingByCode(true);
    const result = await redeemDependentLinkCodeAction(linkCode, linkRelationship);
    if (result.error || !result.data) {
      setIsLinkingByCode(false);
      setLinkCodeError(result.error ?? "No se pudo completar la vinculación con ese código.");
      return;
    }

    const linkedId = result.data.dependentId;
    const reloaded = await loadResponsibleDependents(
      createClient() as unknown as DependentSupabaseClient,
      user.id
    );
    setIsLinkingByCode(false);
    setIsLinkCodeOpen(false);
    setLinkCode("");

    if (reloaded.data) {
      setDependents(reloaded.data);
      const linkedDependent = reloaded.data.find((item) => item.dependentId === linkedId);
      setSelectedDependentId(linkedId);
      if (linkedDependent) {
        startEditingDependent(linkedDependent);
      }
    } else {
      setRefreshKey((current) => current + 1);
    }

    setMessage("Cuenta vinculada correctamente. Revisa los datos capturados por el dependiente y confírmalos o ajústalos.");
  }

  async function confirmDependentWithoutChanges(dependent: DependentRecord) {
    if (!user?.id || !isAuthorizedRole || confirmingDependentId) return;
    setConfirmingDependentId(dependent.dependentId);
    setDependentError(null);
    setMessage(null);
    setError(null);

    const result = await confirmDependentProfileAction(dependent.dependentId);
    if (result.error || !result.data) {
      setConfirmingDependentId(null);
      startEditingDependent(dependent);
      setDependentError(result.error ?? "Revisa y completa los campos obligatorios antes de confirmar.");
      return;
    }

    const reloaded = await loadResponsibleDependents(
      createClient() as unknown as DependentSupabaseClient,
      user.id
    );
    setConfirmingDependentId(null);

    if (reloaded.data) {
      setDependents(reloaded.data);
    } else {
      setRefreshKey((current) => current + 1);
    }

    if (editingDependentId === dependent.dependentId) {
      setIsDependentFormOpen(false);
      setEditingDependentId(null);
    }

    setMessage(`Los datos de ${dependent.displayName} quedaron confirmados.`);
  }

  function startEditingResponsibleProfile() {
    setError(null);
    setMessage(null);
    setProfileConfirmWord("");
    setIsEditingProfile(true);
  }

  function cancelEditingResponsibleProfile() {
    setProfile(savedProfile);
    setProfileConfirmWord("");
    setError(null);
    setIsEditingProfile(false);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !isAuthorizedRole || !isEditingProfile) return;
    if (!isProfileSaveConfirmed(profileConfirmWord)) {
      setError(getProfileSaveConfirmationError());
      return;
    }
    setIsSaving(true);
    setMessage(null);
    setError(null);
    const supabase = createClient();
    const { error: saveError } = await supabase.from("parent_profiles").upsert(
      {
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
      },
      { onConflict: "user_id" }
    );
    setIsSaving(false);
    if (saveError) {
      setError("No se pudo guardar tu perfil. Verifica que la migración del responsable esté aplicada en Supabase.");
      return;
    }
    setSavedProfile(profile);
    setProfileConfirmWord("");
    setIsEditingProfile(false);
    setMessage("Tu información se guardó correctamente.");
  }

  async function addContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user?.id || !isAuthorizedRole || !contactName.trim() || !contactPhone.trim()) return;
    setError(null);
    const supabase = createClient();
    const contactValues = {
      responsible_id: user.id,
      name: contactName.trim(),
      phone: contactPhone.trim(),
      relationship: contactRelationship.trim() || null,
      priority: editingContactId
        ? contacts.find((contact) => contact.id === editingContactId)?.priority ?? 1
        : contacts.length + 1,
    };
    const { data, error: contactError } = editingContactId
      ? await supabase
          .from("emergency_contacts")
          .update(contactValues)
          .eq("id", editingContactId)
          .select("id, name, phone, relationship, priority")
          .single()
      : await supabase
          .from("emergency_contacts")
          .insert(contactValues)
          .select("id, name, phone, relationship, priority")
          .single();
    if (contactError) {
      setError(editingContactId ? "No se pudo actualizar el contacto de emergencia." : "No se pudo agregar el contacto de emergencia.");
      return;
    }
    setContacts((current) =>
      editingContactId
        ? current.map((contact) => (contact.id === editingContactId ? (data as EmergencyContact) : contact))
        : [...current, data as EmergencyContact]
    );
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
    if (!isAuthorizedRole) return;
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
    if (!user?.id || !isAuthorizedRole || !selectedDependentId || !selectedPoiId) return;
    const poi = POI_DATA.find((item) => String(item.id) === selectedPoiId);
    if (!poi) return;
    setIsSendingDestination(true);
    setError(null);
    const supabase = createClient();
    const { data, error: destinationError } = await supabase
      .from("guardian_destinations")
      .insert({
        responsible_id: user.id,
        dependent_id: selectedDependentId,
        poi_id: poi.id,
        destination_name: poi.name,
        latitude: poi.lat,
        longitude: poi.lng,
        message: destinationMessage.trim() || null,
      })
      .select("id, dependent_id, destination_name, status, message, sent_at")
      .single();
    setIsSendingDestination(false);
    if (destinationError) {
      setError("No se pudo enviar el destino. Verifica la relación y los permisos.");
      return;
    }

    const createdDestination: GuardianDestination = {
      id: data.id,
      dependentId: data.dependent_id,
      destinationName: data.destination_name,
      status: data.status,
      message: data.message,
      sentAt: data.sent_at,
    };
    setDestinations((current) => [createdDestination, ...current]);
    setSelectedPoiId("");
    setDestinationMessage("");
    setMessage("El destino se envió correctamente.");
  }

  async function requestLocationShare(dependentId: string) {
    if (requestingDependentId || !isAuthorizedRole) return;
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
    setLocations((current) => [
      ...current.filter((location) => location.dependentId !== dependentId),
      {
        id: shareId as string,
        dependentId,
        isEnabled: false,
        status: "PENDING",
        latitude: null,
        longitude: null,
        accuracy: null,
        lastUpdatedAt: null,
      },
    ]);
    setRequestingDependentId(null);
    setMessage("La solicitud de ubicación quedó pendiente de autorización.");
  }

  async function revokeLocationShare(location: LocationShare, dependentName: string) {
    if (revokingLocationId || !isAuthorizedRole) return;
    if (!window.confirm(`¿Revocar el permiso de ubicación de ${dependentName}? Se eliminarán las últimas coordenadas compartidas.`)) return;

    setRevokingLocationId(location.id);
    setError(null);
    const { error: revokeError } = await createClient().rpc("revoke_location_share", {
      requested_share_id: location.id,
    });
    setRevokingLocationId(null);
    if (revokeError) {
      setError("No se pudo revocar el permiso de ubicación. Verifica que la vinculación siga activa.");
      return;
    }

    setLocations((current) =>
      current.map((item) =>
        item.id === location.id
          ? {
              ...item,
              isEnabled: false,
              status: "REVOKED",
              latitude: null,
              longitude: null,
              accuracy: null,
              lastUpdatedAt: null,
            }
          : item
      )
    );
    setMessage(`Se revocó el permiso de ubicación de ${dependentName}.`);
  }

  if (isAuthLoading || isLoading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-brand-dark text-sm text-gray-400">
        Cargando tu perfil...
      </main>
    );
  }

  if (!user?.id || !isAuthorizedRole) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-brand-dark px-5 text-gray-200">
        <section className="w-full max-w-lg rounded-2xl border border-brand-border bg-brand-panel p-8 text-center">
          <LockKeyhole className="mx-auto text-accent-red" size={28} />
          <h1 className="mt-4 font-display text-2xl text-white">Acceso restringido</h1>
          <p className="mt-2 text-sm leading-6 text-gray-400">
            Solo las cuentas autenticadas con rol de padre, madre o tutor responsable pueden acceder a esta consola y gestionar perfiles dependientes.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-brand-dark hover:bg-emerald-300"
          >
            Volver al inicio
          </Link>
        </section>
      </main>
    );
  }

  const responsibleRoleLabel = role === UserRole.TUTOR ? "Tutor legal responsable" : "Padre, madre o responsable";

  return (
    <main className="min-h-dvh bg-brand-dark px-4 py-5 text-gray-200 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-7xl">
        <header className="border-b border-brand-border pb-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-accent-green">
                Panel del responsable · {responsibleRoleLabel}
              </p>
              <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">
                Hola, {profile.preferredName || profile.fullName || user?.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">
                Gestiona desde aquí la información de las personas que están bajo tu responsabilidad. Tus dependientes no quedarán visibles públicamente ni compartirán ubicación sin autorización explícita.
              </p>
            </div>
            <Link
              href="/?view=map"
              className="inline-flex w-fit items-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green lg:hidden"
            >
              <MapPin size={16} /> Volver al mapa
            </Link>
          </div>
        </header>

        <nav
          aria-label="Navegación del responsable"
          className="sticky top-0 z-10 mt-5 -mx-1 hidden overflow-x-auto border-b border-brand-border bg-brand-dark/95 px-1 py-2 backdrop-blur lg:block"
        >
          <div className="flex min-w-max items-center gap-1">
            <NavButton icon={<LayoutDashboard size={15} />} label="Resumen" onClick={() => goToSection("summary")} />
            <NavButton icon={<Users size={15} />} label="Personas a mi cargo" onClick={() => goToSection("dependents")} />
            <NavButton icon={<UserRound size={15} />} label="Mi perfil" onClick={() => goToSection("profile")} />
            <NavButton icon={<MapPin size={15} />} label="Ubicaciones" onClick={() => goToSection("locations")} />
            <NavButton icon={<MapPin size={15} />} label="Indicar destino" onClick={() => goToSection("destinations")} />
            <NavButton icon={<Bell size={15} />} label="Contactos" onClick={() => goToSection("contacts")} />
            <NavButton icon={<AlertTriangle size={15} />} label="Alertas" onClick={() => goToSection("alerts")} />
            <NavButton icon={<LockKeyhole size={15} />} label="Privacidad" onClick={() => goToSection("privacy")} />
            <NavButton icon={<Settings size={15} />} label="Configuración" onClick={() => goToSection("settings")} />
            <Link
              href="/?view=map"
              className="ml-2 inline-flex items-center gap-2 rounded-lg bg-accent-green px-3 py-2 text-xs font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
            >
              <MapPin size={15} /> Volver al mapa
            </Link>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="ml-2 inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-gray-400 transition hover:bg-accent-red/10 hover:text-accent-red"
            >
              <LogOut size={15} /> Cerrar sesión
            </button>
          </div>
        </nav>
        <div className="mt-5 lg:hidden">
          <label htmlFor="mobile-section" className="sr-only">
            Ir a una sección
          </label>
          <select
            id="mobile-section"
            defaultValue="summary"
            onChange={(event) => goToSection(event.target.value)}
            className="w-full rounded-xl border border-brand-border bg-brand-panel px-3 py-3 text-sm text-white outline-none focus:border-accent-green"
          >
            <option value="summary">Resumen</option>
            <option value="dependents">Personas a mi cargo</option>
            <option value="profile">Mi perfil</option>
            <option value="contacts">Contactos de emergencia</option>
            <option value="locations">Ubicaciones</option>
            <option value="destinations">Destinos</option>
            <option value="alerts">Alertas</option>
            <option value="privacy">Privacidad y permisos</option>
            <option value="settings">Configuración</option>
          </select>
        </div>

        {(message || error) && (
          <div
            role={error ? "alert" : "status"}
            className={`mt-6 flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
              error
                ? "border-accent-red/30 bg-accent-red/10 text-accent-red"
                : "border-accent-green/30 bg-accent-green/10 text-accent-green"
            }`}
          >
            <span>{error ?? message}</span>
            {error && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setIsLoading(true);
                  setRefreshKey((current) => current + 1);
                }}
                className="w-fit rounded-md border border-current px-3 py-1.5 text-xs font-semibold"
              >
                Reintentar
              </button>
            )}
          </div>
        )}

        <section id="summary" className="mt-7 scroll-mt-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent-green">Vista general</p>
              <h2 className="mt-1 font-display text-2xl text-white">Tu estado de seguridad</h2>
              <p className="mt-1 text-sm text-gray-400">Revisa rápidamente lo importante y administra los perfiles bajo tu cuidado.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openNewDependentForm("STUDENT")}
                className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-3.5 py-2.5 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
              >
                <UserPlus size={16} /> Agregar dependiente
              </button>
              <button
                type="button"
                onClick={openLinkCodeForm}
                className="inline-flex items-center gap-2 rounded-lg border border-accent-green/50 bg-brand-panel px-3.5 py-2.5 text-sm font-medium text-accent-green transition hover:bg-accent-green/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
              >
                <KeyRound size={16} /> Vincular con código
              </button>
              <button
                type="button"
                onClick={() => goToSection("contacts")}
                className="inline-flex items-center gap-2 rounded-lg border border-brand-border bg-brand-panel px-3.5 py-2.5 text-sm font-medium text-gray-200 transition hover:border-accent-green/50 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
              >
                <Plus size={16} /> Agregar contacto
              </button>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              label="Personas a mi cargo"
              value={String(dependents.length)}
              detail={dependents.length ? `${activeDependents.length} con vínculo activo` : "Aún no hay vínculos"}
              icon={<Users size={18} />}
            />
            <SummaryCard
              label="Contactos de emergencia"
              value={String(contacts.length)}
              detail={contacts.length ? "Disponibles para apoyo" : "Conviene agregar uno"}
              icon={<Bell size={18} />}
            />
            <SummaryCard
              label="Estado de la cuenta"
              value="Activa"
              detail={responsibleRoleLabel}
              icon={<ShieldCheck size={18} />}
            />
            <SummaryCard
              label="Alertas pendientes"
              value={String(pendingAlertsCount)}
              detail={
                activeSosAlertsCount > 0
                  ? `${activeSosAlertsCount} requieren atención inmediata`
                  : pendingAlertsCount > 0
                    ? "En atención activa"
                    : "No hay alertas nuevas"
              }
              icon={<AlertTriangle size={18} />}
            />
          </div>
          {activeSosAlertsCount > 0 && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-accent-red/40 bg-accent-red/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 shrink-0 text-accent-red" size={18} />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Tienes {activeSosAlertsCount} {activeSosAlertsCount === 1 ? "alerta SOS activa" : "alertas SOS activas"}
                  </p>
                  <p className="mt-1 text-xs text-gray-300">
                    Una persona bajo tu cuidado solicitó apoyo urgente. Revisa su mensaje o ubicación adjunta y confírmale que estás atendiendo la alerta.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => goToSection("alerts")}
                className="w-fit shrink-0 rounded-lg bg-accent-red px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:opacity-95"
              >
                Atender alertas ahora
              </button>
            </div>
          )}
          {!dependents.length && !isDependentFormOpen && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-accent-green/30 bg-accent-green/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-white">Registra a las personas bajo tu cuidado</p>
                <p className="mt-1 text-xs text-gray-300">
                  Puedes dar de alta perfiles de menores/estudiantes o de personas que requieren asistencia sin exponer sus datos públicamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewDependentForm("STUDENT")}
                className="w-fit rounded-lg bg-accent-green px-3.5 py-2 text-xs font-semibold text-brand-dark hover:bg-emerald-300"
              >
                Agregar dependiente
              </button>
            </div>
          )}
          {!contacts.length && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-white">Agrega un contacto de emergencia</p>
                <p className="mt-1 text-xs text-gray-300">Tener al menos una persona de apoyo facilita actuar ante una situación urgente.</p>
              </div>
              <button
                type="button"
                onClick={() => goToSection("contacts")}
                className="w-fit rounded-lg border border-accent-yellow/50 px-3 py-2 text-xs font-semibold text-accent-yellow hover:bg-accent-yellow/10"
              >
                Configurar ahora
              </button>
            </div>
          )}
        </section>

        <section id="dependents" className="mt-8 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <PanelHeading icon={<Users size={20} />} title="Personas a mi cargo" />
              <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-400">
                Registra perfiles nuevos o vincula con código una cuenta existente de menor/estudiante o persona asistida para revisar, confirmar y actualizar sus datos.
              </p>
            </div>
            {!isDependentFormOpen && !isLinkCodeOpen && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openLinkCodeForm}
                  className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg border border-accent-green/50 px-3.5 py-2.5 text-sm font-semibold text-accent-green transition hover:bg-accent-green/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
                >
                  <KeyRound size={16} /> Vincular con código
                </button>
                <button
                  type="button"
                  onClick={() => openNewDependentForm("STUDENT")}
                  className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
                >
                  <UserPlus size={16} /> Agregar dependiente
                </button>
              </div>
            )}
          </div>

          {pendingConfirmationDependents.length > 0 && !isDependentFormOpen && (
            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-3">
                <AlertTriangle className="mt-0.5 shrink-0 text-accent-yellow" size={18} />
                <div>
                  <p className="text-sm font-semibold text-white">
                    {pendingConfirmationDependents.length === 1
                      ? "1 perfil tiene datos pendientes de confirmación"
                      : `${pendingConfirmationDependents.length} perfiles tienen datos pendientes de confirmación`}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-gray-300">
                    Revisa la información capturada por la persona dependiente y confírmala o corrígela antes de dejarla activa.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => startEditingDependent(pendingConfirmationDependents[0])}
                className="w-fit shrink-0 rounded-lg border border-accent-yellow/50 px-3.5 py-2 text-xs font-semibold text-accent-yellow hover:bg-accent-yellow/10"
              >
                Revisar ahora
              </button>
            </div>
          )}

          {isLinkCodeOpen && (
            <form
              onSubmit={(event) => void redeemLinkCode(event)}
              noValidate
              className="mt-6 rounded-2xl border border-brand-border bg-brand-dark/50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-3 border-b border-brand-border pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-green">
                    Vinculación segura por código temporal
                  </p>
                  <h3 className="mt-1 font-display text-xl text-white">
                    Conectar cuenta existente de menor o persona asistida
                  </h3>
                  <p className="mt-1 text-xs text-gray-400">
                    Ingresa el código de 8 caracteres generado en el perfil del dependiente. Una vez vinculado podrás revisar, confirmar y editar sus datos.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isLinkingByCode}
                  onClick={() => setIsLinkCodeOpen(false)}
                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-brand-border px-3 py-2 text-xs text-gray-400 hover:text-white disabled:opacity-50"
                >
                  <X size={15} /> Cancelar
                </button>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field
                  label="Código de vinculación"
                  value={linkCode}
                  onChange={setLinkCode}
                  placeholder="Ej. K7M4-P9X2"
                  required
                />
                <Field
                  label="Vínculo o parentesco"
                  value={linkRelationship}
                  onChange={setLinkRelationship}
                  placeholder="Ej. Madre, padre, tutor legal o cuidador"
                  required
                />
              </div>

              {linkCodeError && (
                <p
                  role="alert"
                  className="mt-4 rounded-lg border border-accent-red/30 bg-accent-red/10 px-4 py-3 text-sm text-accent-red"
                >
                  {linkCodeError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isLinkingByCode}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-5 py-3 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <KeyRound size={16} />
                  {isLinkingByCode ? "Vinculando cuenta..." : "Vincular y revisar datos"}
                </button>
                <button
                  type="button"
                  disabled={isLinkingByCode}
                  onClick={() => setIsLinkCodeOpen(false)}
                  className="inline-flex items-center gap-2 rounded-lg border border-brand-border px-4 py-3 text-sm text-gray-300 hover:text-white disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {isDependentFormOpen && (
            <form
              onSubmit={(event) => void saveDependent(event)}
              noValidate
              className="mt-6 rounded-2xl border border-brand-border bg-brand-dark/50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-3 border-b border-brand-border pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-accent-green">
                    {isReviewingPending
                      ? "Revisión y confirmación obligatoria"
                      : editingDependentId
                        ? "Edición de perfil vinculado"
                        : "Alta de persona dependiente"}
                  </p>
                  <h3 className="mt-1 font-display text-xl text-white">
                    {isReviewingPending
                      ? "Revisa los datos capturados por el dependiente"
                      : editingDependentId
                        ? "Actualizar datos del dependiente"
                        : "Selecciona el tipo de perfil y completa los datos"}
                  </h3>
                  {isReviewingPending && (
                    <p className="mt-1 text-xs text-gray-400">
                      Confirma los datos tal como están si son correctos, o modifica cualquier campo y guarda para dejarlos confirmados.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={isSavingDependent}
                  onClick={closeDependentForm}
                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-brand-border px-3 py-2 text-xs text-gray-400 hover:text-white disabled:opacity-50"
                >
                  <X size={15} /> Cancelar
                </button>
              </div>

              <fieldset className="mt-5" disabled={Boolean(editingDependentId) || isSavingDependent}>
                <legend className="mb-3 text-sm font-medium text-gray-300">
                  Clase de perfil dependiente <span className="text-accent-green">*</span>
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <CategoryCard
                    active={dependentForm.category === "STUDENT"}
                    disabled={Boolean(editingDependentId)}
                    icon={<UserRound size={20} />}
                    title="Menor o estudiante"
                    detail="Para niñas, niños y adolescentes menores de 18 años bajo tu responsabilidad."
                    onClick={() => updateDependentField("category", "STUDENT")}
                  />
                  <CategoryCard
                    active={dependentForm.category === "ASSISTED"}
                    disabled={Boolean(editingDependentId)}
                    icon={<HeartHandshake size={20} />}
                    title="Persona que requiere asistencia"
                    detail="Para personas con necesidades de apoyo, accesibilidad, movilidad u orientación."
                    onClick={() => updateDependentField("category", "ASSISTED")}
                  />
                </div>
              </fieldset>

              <div className="mt-6">
                <h4 className="text-sm font-semibold text-white">Datos principales y vínculo</h4>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Nombre completo"
                    value={dependentForm.fullName}
                    onChange={(value) => updateDependentField("fullName", value)}
                    placeholder="Nombre y apellidos"
                    required
                  />
                  <Field
                    label="Nombre preferido"
                    value={dependentForm.preferredName}
                    onChange={(value) => updateDependentField("preferredName", value)}
                    placeholder="Opcional"
                  />
                  <Field
                    label="Vínculo o parentesco"
                    value={dependentForm.relationship}
                    onChange={(value) => updateDependentField("relationship", value)}
                    placeholder="Ej. Madre, padre, tutor legal o familiar"
                    required
                  />
                  <Field
                    label="Fecha de nacimiento"
                    type="date"
                    value={dependentForm.birthDate}
                    onChange={(value) => updateDependentField("birthDate", value)}
                    required={dependentForm.category === "STUDENT"}
                  />
                  <div className="rounded-lg border border-brand-border bg-brand-panel/60 px-3 py-3 text-sm">
                    <span className="block text-xs text-gray-500">Edad calculada</span>
                    <span className="mt-1 block text-white">
                      {calculatedDependentAge === null
                        ? dependentForm.category === "STUDENT"
                          ? "Indica la fecha (debe ser menor de 18 años)"
                          : "Opcional — se calculará al indicar la fecha"
                        : dependentForm.category === "STUDENT" && calculatedDependentAge >= 18
                          ? `${calculatedDependentAge} años (debe ser menor de 18 años)`
                          : `${calculatedDependentAge} años`}
                    </span>
                  </div>
                  <Field
                    label="Ciudad o zona"
                    value={dependentForm.city}
                    onChange={(value) => updateDependentField("city", value)}
                    placeholder="Ej. Guadalajara, Zapopan, Tlaquepaque"
                  />
                  <Field
                    label="Teléfono de contacto (opcional)"
                    type="tel"
                    value={dependentForm.contactPhone}
                    onChange={(value) => updateDependentField("contactPhone", value)}
                    placeholder="Solo si cuenta con línea autorizada"
                  />
                  {dependentForm.category === "STUDENT" && (
                    <label className="block text-sm text-gray-300">
                      <span className="mb-2 block">Nivel educativo (opcional)</span>
                      <select
                        value={dependentForm.educationLevel}
                        onChange={(event) => updateDependentField("educationLevel", event.target.value)}
                        className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none focus:border-accent-green"
                      >
                        <option value="">No especificado</option>
                        <option value="Preescolar">Preescolar</option>
                        <option value="Primaria">Primaria</option>
                        <option value="Secundaria">Secundaria</option>
                        <option value="Preparatoria / Media superior">Preparatoria / Media superior</option>
                        <option value="Otro">Otro</option>
                      </select>
                    </label>
                  )}
                </div>
              </div>

              <div className="mt-7 border-t border-brand-border pt-6">
                <div className="flex items-start gap-2.5">
                  <HeartPulse className="mt-0.5 shrink-0 text-accent-green" size={18} />
                  <div>
                    <h4 className="text-sm font-semibold text-white">Salud y emergencias (opcional)</h4>
                    <p className="mt-0.5 text-xs text-gray-400">
                      Registra únicamente información relevante para actuar en una emergencia.
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm text-gray-300">
                    <span className="mb-2 block">Tipo de sangre</span>
                    <select
                      value={dependentForm.bloodType}
                      onChange={(event) => updateDependentField("bloodType", event.target.value)}
                      className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none focus:border-accent-green"
                    >
                      <option value="">No especificado</option>
                      {BLOOD_TYPE_OPTIONS.map((bloodType) => (
                        <option key={bloodType} value={bloodType}>
                          {bloodType}
                        </option>
                      ))}
                    </select>
                  </label>
                  <TextArea
                    label="Alergias"
                    value={dependentForm.allergies}
                    onChange={(value) => updateDependentField("allergies", value)}
                    placeholder="Indica alergias importantes o deja vacío"
                  />
                  <TextArea
                    label="Medicamentos importantes"
                    value={dependentForm.medications}
                    onChange={(value) => updateDependentField("medications", value)}
                  />
                  <TextArea
                    label="Condiciones médicas relevantes"
                    value={dependentForm.medicalConditions}
                    onChange={(value) => updateDependentField("medicalConditions", value)}
                  />
                  <TextArea
                    label="Necesidades de apoyo"
                    value={dependentForm.supportNeeds}
                    onChange={(value) => updateDependentField("supportNeeds", value)}
                  />
                  <TextArea
                    label="Indicaciones para una emergencia"
                    value={dependentForm.emergencyNotes}
                    onChange={(value) => updateDependentField("emergencyNotes", value)}
                  />
                </div>
              </div>

              {dependentForm.category === "ASSISTED" && (
                <div className="mt-7 border-t border-brand-border pt-6">
                  <h4 className="text-sm font-semibold text-white">Comunicación, accesibilidad y movilidad (opcional)</h4>
                  <p className="mt-1 text-xs text-gray-400">
                    Selecciona los apoyos útiles para brindar acompañamiento adecuado.
                  </p>
                  <div className="mt-4 space-y-5">
                    <OptionGroup
                      title="Preferencias de comunicación"
                      options={COMMUNICATION_OPTIONS}
                      selected={dependentForm.communicationPreferences}
                      onToggle={(value) => toggleDependentOption("communicationPreferences", value)}
                    />
                    <OptionGroup
                      title="Necesidades de accesibilidad"
                      options={ACCESSIBILITY_OPTIONS}
                      selected={dependentForm.accessibilityNeeds}
                      onToggle={(value) => toggleDependentOption("accessibilityNeeds", value)}
                    />
                    <OptionGroup
                      title="Apoyos de movilidad y orientación"
                      options={MOBILITY_OPTIONS}
                      selected={dependentForm.mobilityNeeds}
                      onToggle={(value) => toggleDependentOption("mobilityNeeds", value)}
                    />
                    <TextArea
                      label="Indicaciones adicionales de orientación"
                      value={dependentForm.orientationNotes}
                      onChange={(value) => updateDependentField("orientationNotes", value)}
                      placeholder="Referencias o pautas en caso de desorientación"
                    />
                  </div>
                </div>
              )}

              <p className="mt-6 rounded-lg border border-brand-border bg-brand-panel/60 px-3.5 py-3 text-xs leading-5 text-gray-400">
                Al guardar este perfil no se crea una cuenta con contraseña ni se activa la ubicación del dependiente. La compartición de ubicación permanece desactivada y sujeta a consentimiento explícito.
              </p>

              {dependentError && (
                <p
                  role="alert"
                  className="mt-4 rounded-lg border border-accent-red/30 bg-accent-red/10 px-4 py-3 text-sm text-accent-red"
                >
                  {dependentError}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isSavingDependent || Boolean(confirmingDependentId)}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-5 py-3 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
                >
                  {isSavingDependent ? (
                    "Guardando dependiente..."
                  ) : (
                    <>
                      <Check size={16} />{" "}
                      {isReviewingPending
                        ? "Guardar ajustes y confirmar"
                        : editingDependentId
                          ? "Guardar cambios del dependiente"
                          : "Registrar dependiente"}
                    </>
                  )}
                </button>
                {isReviewingPending && editingDependent && (
                  <button
                    type="button"
                    disabled={isSavingDependent || confirmingDependentId === editingDependent.dependentId}
                    onClick={() => void confirmDependentWithoutChanges(editingDependent)}
                    className="inline-flex items-center gap-2 rounded-lg border border-accent-green/60 px-4 py-3 text-sm font-semibold text-accent-green transition hover:bg-accent-green/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ShieldCheck size={16} />
                    {confirmingDependentId === editingDependent.dependentId
                      ? "Confirmando..."
                      : "Confirmar datos sin cambios"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSavingDependent || Boolean(confirmingDependentId)}
                  onClick={closeDependentForm}
                  className="inline-flex items-center gap-2 rounded-lg border border-brand-border px-4 py-3 text-sm text-gray-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {dependents.length > 0 ? (
            <div className="mt-6 grid gap-3 md:grid-cols-2">
              {dependents.map((dependent) => (
                <article
                  key={dependent.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-brand-border bg-brand-dark/40 p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-base font-semibold text-white">{dependent.displayName}</p>
                        {dependent.preferredName && dependent.fullName && dependent.preferredName !== dependent.fullName && (
                          <p className="text-xs text-gray-400">{dependent.fullName}</p>
                        )}
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                          dependent.category === "ASSISTED"
                            ? "border-accent-yellow/40 bg-accent-yellow/10 text-accent-yellow"
                            : "border-accent-green/30 bg-accent-green/10 text-accent-green"
                        }`}
                      >
                        {getDependentCategoryLabel(dependent.category)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-gray-400">
                      {dependent.relationship} · {relationshipStatusLabels[dependent.status]}
                      {dependent.age !== null ? ` · ${dependent.age} años` : ""}
                      {dependent.city ? ` · ${dependent.city}` : ""}
                    </p>

                    {dependent.status === "ACTIVE" && (
                      <p
                        className={`mt-2 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          dependent.requiresConfirmation
                            ? "border-accent-yellow/40 bg-accent-yellow/10 text-accent-yellow"
                            : "border-accent-green/30 bg-accent-green/10 text-accent-green"
                        }`}
                      >
                        {dependent.requiresConfirmation ? (
                          <>
                            <AlertTriangle size={12} /> Datos pendientes de tu confirmación
                          </>
                        ) : (
                          <>
                            <ShieldCheck size={12} /> Datos confirmados por responsable
                          </>
                        )}
                      </p>
                    )}

                    {(dependent.bloodType || dependent.educationLevel || dependent.supportNeeds) && (
                      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-gray-300">
                        {dependent.educationLevel && (
                          <span className="rounded-md border border-brand-border bg-brand-panel px-2 py-0.5">
                            {dependent.educationLevel}
                          </span>
                        )}
                        {dependent.bloodType && (
                          <span className="rounded-md border border-brand-border bg-brand-panel px-2 py-0.5">
                            Sangre {dependent.bloodType}
                          </span>
                        )}
                        {dependent.supportNeeds && (
                          <span className="rounded-md border border-brand-border bg-brand-panel px-2 py-0.5">
                            Apoyo registrado
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {dependent.status === "ACTIVE" && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-brand-border/70 pt-3">
                      {dependent.requiresConfirmation && dependent.category ? (
                        <>
                          <button
                            type="button"
                            onClick={() => startEditingDependent(dependent)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-accent-green px-3 py-1.5 text-xs font-semibold text-brand-dark transition hover:bg-emerald-300"
                          >
                            <Pencil size={13} /> Revisar y confirmar
                          </button>
                          <button
                            type="button"
                            disabled={confirmingDependentId === dependent.dependentId}
                            onClick={() => void confirmDependentWithoutChanges(dependent)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/50 px-3 py-1.5 text-xs font-medium text-accent-green transition hover:bg-accent-green/10 disabled:opacity-50"
                          >
                            <Check size={13} />
                            {confirmingDependentId === dependent.dependentId ? "Confirmando..." : "Confirmar tal cual"}
                          </button>
                        </>
                      ) : (
                        dependent.category && (
                          <button
                            type="button"
                            onClick={() => startEditingDependent(dependent)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border px-3 py-1.5 text-xs font-medium text-gray-300 transition hover:border-accent-green/50 hover:text-white"
                          >
                            <Pencil size={13} /> Editar perfil
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDependentId(dependent.dependentId);
                          goToSection("destinations");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-accent-green/40 px-3 py-1.5 text-xs font-medium text-accent-green transition hover:bg-accent-green/10"
                      >
                        <MapPin size={13} /> Indicar destino
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            !isDependentFormOpen && !isLinkCodeOpen && (
              <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-6 text-center">
                <span className="mx-auto block w-fit text-gray-500">
                  <HeartHandshake size={28} />
                </span>
                <p className="mt-2 text-sm font-medium text-white">Aún no hay personas vinculadas</p>
                <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-gray-500">
                  Agrega un perfil nuevo o vincula con código una cuenta existente de menor/estudiante o persona que requiere asistencia.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNewDependentForm("STUDENT")}
                    className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-xs font-semibold text-brand-dark hover:bg-emerald-300"
                  >
                    <UserPlus size={15} /> Agregar dependiente
                  </button>
                  <button
                    type="button"
                    onClick={openLinkCodeForm}
                    className="inline-flex items-center gap-2 rounded-lg border border-accent-green/50 px-4 py-2.5 text-xs font-semibold text-accent-green hover:bg-accent-green/10"
                  >
                    <KeyRound size={15} /> Vincular con código
                  </button>
                </div>
              </div>
            )
          )}
        </section>

        <form id="profile" onSubmit={saveProfile} className="mt-5 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-green/10 text-accent-green">
                <ShieldCheck size={20} />
              </span>
              <div>
                <h2 className="font-display text-2xl text-white">Mi perfil</h2>
                <p className="mt-1 text-sm text-gray-400">Mantén actualizados tus datos personales y tus preferencias como persona responsable.</p>
              </div>
            </div>
            {!isEditingProfile && (
              <button
                type="button"
                onClick={startEditingResponsibleProfile}
                className="inline-flex w-fit shrink-0 items-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
              >
                <Pencil size={15} /> Editar datos
              </button>
            )}
          </div>
          <fieldset disabled={!isEditingProfile || isSaving} className="disabled:opacity-80">
            <div className="mt-7 grid gap-4 sm:grid-cols-2">
              <Field label="Nombre completo" value={profile.fullName} onChange={(value) => setProfile({ ...profile, fullName: value })} required />
              <Field label="Nombre preferido" value={profile.preferredName} onChange={(value) => setProfile({ ...profile, preferredName: value })} />
              <Field label="Teléfono" value={profile.phone} onChange={(value) => setProfile({ ...profile, phone: value })} type="tel" />
              <Field
                label="Relación"
                value={profile.relationship}
                onChange={(value) => setProfile({ ...profile, relationship: value })}
                placeholder="Ej. padre, madre o tutor legal"
              />
              <Field label="Ciudad o zona" value={profile.city} onChange={(value) => setProfile({ ...profile, city: value })} />
              <Field label="Dirección (opcional)" value={profile.address} onChange={(value) => setProfile({ ...profile, address: value })} />
            </div>
            <div className="mt-7 border-t border-brand-border pt-6">
              <h3 className="text-sm font-semibold text-white">Preferencias</h3>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Toggle
                  label="Recibir alertas"
                  checked={profile.notificationsEnabled}
                  onChange={(checked) => setProfile({ ...profile, notificationsEnabled: checked })}
                />
                <Toggle
                  label="Compartir mi ubicación"
                  checked={profile.locationSharingEnabled}
                  onChange={(checked) => setProfile({ ...profile, locationSharingEnabled: checked })}
                />
              </div>
            </div>
          </fieldset>
          {isEditingProfile && (
            <div className="mt-7">
              <ProfileEditControls
                isEditing={true}
                isSaving={isSaving}
                confirmWord={profileConfirmWord}
                onConfirmWordChange={setProfileConfirmWord}
                onStartEdit={startEditingResponsibleProfile}
                onCancelEdit={cancelEditingResponsibleProfile}
                saveLabel="Guardar cambios"
              />
            </div>
          )}
        </form>

        <section id="contacts" className="mt-5 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8">
          <PanelHeading icon={<Bell size={20} />} title="Contactos de emergencia" />
          <p className="mt-2 text-sm text-gray-400">Personas que pueden ayudarte si una persona a tu cargo necesita atención.</p>
          <form onSubmit={addContact} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto]">
            <input
              aria-label="Nombre del contacto"
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              placeholder="Nombre"
              required
              className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green"
            />
            <input
              aria-label="Teléfono del contacto"
              value={contactPhone}
              onChange={(event) => setContactPhone(event.target.value)}
              placeholder="Teléfono"
              required
              className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green"
            />
            <input
              aria-label="Relación con el contacto"
              value={contactRelationship}
              onChange={(event) => setContactRelationship(event.target.value)}
              placeholder="Relación (opcional)"
              className="rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green"
            />
            <button className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green">
              <Plus size={16} /> {editingContactId ? "Guardar contacto" : "Agregar contacto"}
            </button>
            {editingContactId && (
              <button
                type="button"
                onClick={cancelEditingContact}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-border px-4 py-3 text-sm text-gray-400 hover:text-white"
              >
                <X size={16} /> Cancelar
              </button>
            )}
          </form>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {contacts.map((contact) => (
              <article
                key={contact.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-brand-border bg-brand-dark/40 p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{contact.name}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {contact.relationship || "Contacto de emergencia"} · {contact.phone}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEditingContact(contact)}
                    aria-label={`Editar a ${contact.name}`}
                    className="rounded-md p-2 text-gray-500 hover:bg-brand-card hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar a ${contact.name} de tus contactos de emergencia?`)) void removeContact(contact.id);
                    }}
                    aria-label={`Eliminar a ${contact.name}`}
                    className="rounded-md p-2 text-gray-500 hover:bg-accent-red/10 hover:text-accent-red focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-red"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            ))}
          </div>
          {contacts.length === 0 && (
            <EmptyState
              icon={<HeartHandshake size={26} />}
              title="Aún no tienes contactos de emergencia"
              detail="Agrega al menos una persona de confianza para tener apoyo disponible."
            />
          )}
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="locations" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
            <PanelHeading icon={<MapPin size={20} />} title="Ubicaciones de personas a mi cargo" />
            <p className="mt-3 text-xs leading-5 text-gray-500">
              La ubicación solo se comparte con responsables autorizados y siempre requiere autorización explícita del dependiente.
            </p>
            {dependents.length ? (
              <div className="mt-5 space-y-3">
                {dependents.map((dependent) => {
                  const location = locations.find((item) => item.dependentId === dependent.dependentId);
                  const statusLabel =
                    location?.status === "ACTIVE" && location.isEnabled
                      ? "Compartiendo"
                      : location?.status === "PENDING"
                        ? "Pendiente"
                        : location?.status === "REJECTED"
                          ? "Rechazada"
                          : location?.status === "REVOKED"
                            ? "Revocada"
                            : location?.status === "EXPIRED"
                              ? "Vencida"
                              : location?.status === "PAUSED"
                                ? "Pausada"
                                : "Sin permiso";
                  return (
                    <article key={dependent.id} className="rounded-xl border border-brand-border bg-brand-dark/40 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-medium text-white">
                            {dependent.displayName}{" "}
                            <span className="text-xs font-normal text-gray-500">
                              · {getDependentCategoryLabel(dependent.category)}
                            </span>
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {location?.lastUpdatedAt && location.status === "ACTIVE"
                              ? `Última actualización: ${new Date(location.lastUpdatedAt).toLocaleString("es-MX")}`
                              : "No se muestran coordenadas hasta contar con autorización activa."}
                          </p>
                        </div>
                        {location ? (
                          <span className={location.status === "ACTIVE" && location.isEnabled ? "text-sm text-accent-green" : "text-sm text-gray-500"}>
                            {statusLabel}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={requestingDependentId === dependent.dependentId || dependent.status !== "ACTIVE"}
                            onClick={() => void requestLocationShare(dependent.dependentId)}
                            className="inline-flex w-fit items-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <MapPin size={14} />{" "}
                            {requestingDependentId === dependent.dependentId ? "Solicitando..." : "Solicitar ubicación"}
                          </button>
                        )}
                      </div>
                      {location?.status === "ACTIVE" && location.isEnabled && location.lastUpdatedAt && (
                        <Link
                          href={`/?view=map&dependentId=${encodeURIComponent(dependent.dependentId)}&locationShareId=${encodeURIComponent(location.id)}`}
                          className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-accent-green hover:underline"
                        >
                          <MapPin size={14} /> Ver en el mapa
                        </Link>
                      )}
                      {location && location.status !== "REVOKED" && location.status !== "EXPIRED" && (
                        <button
                          type="button"
                          disabled={revokingLocationId !== null}
                          onClick={() => void revokeLocationShare(location, dependent.displayName)}
                          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-accent-red/50 bg-white px-3 py-2 text-sm font-semibold text-accent-red transition hover:bg-accent-red/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-red disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <X size={15} />
                          {revokingLocationId === location.id ? "Revocando..." : "Revocar permiso"}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="No hay personas vinculadas" detail="Cuando registres una persona dependiente podrás gestionar sus permisos de ubicación." />
            )}
          </section>

          <section id="destinations" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
            <PanelHeading icon={<MapPin size={20} />} title="Indicar destino" />
            <p className="mt-3 text-xs leading-5 text-gray-500">
              Selecciona una persona vinculada y un punto seguro. La persona recibirá la instrucción y podrá consultar su ruta.
            </p>
            <form onSubmit={sendDestination} className="mt-5 space-y-3">
              <select
                aria-label="Seleccionar persona dependiente"
                value={selectedDependentId}
                onChange={(event) => setSelectedDependentId(event.target.value)}
                disabled={!activeDependents.length}
                className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none focus:border-accent-green"
              >
                <option value="">
                  {activeDependents.length ? "Selecciona una persona" : "No hay personas vinculadas activas"}
                </option>
                {activeDependents.map((dependent) => (
                  <option key={dependent.dependentId} value={dependent.dependentId}>
                    {dependent.displayName} · {getDependentCategoryLabel(dependent.category)} ({dependent.relationship})
                  </option>
                ))}
              </select>
              <select
                aria-label="Seleccionar destino seguro"
                value={selectedPoiId}
                onChange={(event) => setSelectedPoiId(event.target.value)}
                disabled={!activeDependents.length}
                className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none focus:border-accent-green"
              >
                <option value="">Selecciona un destino seguro</option>
                {POI_DATA.map((poi) => (
                  <option key={poi.id} value={poi.id}>
                    {poi.name}
                  </option>
                ))}
              </select>
              <textarea
                value={destinationMessage}
                onChange={(event) => setDestinationMessage(event.target.value)}
                disabled={!activeDependents.length}
                placeholder="Mensaje opcional"
                rows={2}
                className="w-full resize-none rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-sm text-white outline-none placeholder:text-gray-600 focus:border-accent-green"
              />
              <button
                disabled={!activeDependents.length || !selectedDependentId || !selectedPoiId || isSendingDestination}
                className="inline-flex items-center gap-2 rounded-lg bg-accent-green px-4 py-3 text-sm font-semibold text-brand-dark disabled:cursor-not-allowed disabled:opacity-40"
              >
                <MapPin size={16} /> {isSendingDestination ? "Enviando..." : "Enviar destino"}
              </button>
            </form>
            {destinations.length > 0 && (
              <div className="mt-5 border-t border-brand-border pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Instrucciones recientes</p>
                <div className="mt-3 space-y-2">
                  {destinations.slice(0, 4).map((destination) => {
                    const targetDependent = dependents.find((item) => item.dependentId === destination.dependentId);
                    const isExpired = destination.expiresAt
                      ? isGuardianDestinationExpired(destination.expiresAt)
                      : false;
                    return (
                      <p key={destination.id} className="text-xs text-gray-400">
                        {targetDependent ? `${targetDependent.displayName}: ` : ""}
                        {destination.destinationName} ·{" "}
                        <span className="font-medium text-white">
                          {getGuardianDestinationStatusLabel(destination.status, isExpired)}
                        </span>
                      </p>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="alerts" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
            <PanelHeading icon={<AlertTriangle size={20} />} title="Alertas" />
            {alertsMigrationMissing ? (
              <div className="mt-5 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 p-4 text-xs leading-5 text-gray-300">
                Para activar la bandeja de alertas SOS en tiempo real, ejecuta la migración{" "}
                <code className="font-mono text-white">202612070001_safety_alerts_and_realtime.sql</code>{" "}
                en el SQL Editor de Supabase.
              </div>
            ) : safetyAlerts.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-5">
                <p className="text-sm font-medium text-white">No tienes alertas nuevas</p>
                <p className="mt-1 text-xs leading-5 text-gray-500">
                  Aquí aparecerán en tiempo real las alertas SOS y solicitudes de apoyo enviadas por las personas vinculadas a tu cuenta.
                </p>
              </div>
            ) : (
              <ul className="mt-5 space-y-3">
                {safetyAlerts.map((alert) => {
                  const targetDependent = dependents.find(
                    (item) => item.dependentId === alert.dependentId
                  );
                  const dependentLabel =
                    targetDependent?.displayName ?? "Persona vinculada";
                  const categoryLabel = targetDependent
                    ? getDependentCategoryLabel(targetDependent.category)
                    : null;
                  const mapsUrl =
                    alert.latitude !== null && alert.longitude !== null
                      ? `https://www.google.com/maps/search/?api=1&query=${alert.latitude},${alert.longitude}`
                      : null;

                  return (
                    <li
                      key={alert.id}
                      className={`rounded-xl border p-4 ${
                        alert.status === "ACTIVE"
                          ? "border-accent-red/50 bg-accent-red/10"
                          : alert.status === "ACKNOWLEDGED"
                            ? "border-accent-yellow/40 bg-accent-yellow/10"
                            : "border-brand-border bg-brand-dark/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-white">
                            {dependentLabel}
                            {categoryLabel ? (
                              <span className="ml-2 text-xs font-normal text-gray-400">
                                ({categoryLabel})
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-gray-300">
                            {getSafetyAlertTypeLabel(alert.alertType)} ·{" "}
                            <span
                              className={
                                alert.status === "ACTIVE"
                                  ? "text-accent-red"
                                  : alert.status === "ACKNOWLEDGED"
                                    ? "text-accent-yellow"
                                    : "text-accent-green"
                              }
                            >
                              {getSafetyAlertStatusLabel(alert.status)}
                            </span>
                          </p>
                        </div>
                        <span className="text-[11px] text-gray-400">
                          {new Date(alert.createdAt).toLocaleString("es-MX")}
                        </span>
                      </div>

                      {alert.message && (
                        <p className="mt-2.5 rounded-lg border border-brand-border bg-brand-panel/70 px-3 py-2 text-sm text-white">
                          {alert.message}
                        </p>
                      )}

                      {mapsUrl && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400">
                          <span>
                            Ubicación adjunta: {alert.latitude?.toFixed(5)},{" "}
                            {alert.longitude?.toFixed(5)}
                            {alert.accuracy !== null
                              ? ` (±${Math.round(alert.accuracy)} m)`
                              : ""}
                          </span>
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 font-semibold text-accent-blue hover:underline"
                          >
                            <ExternalLink size={13} />
                            Ver punto en mapa
                          </a>
                        </div>
                      )}

                      {alert.status !== "RESOLVED" && (
                        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-brand-border/70 pt-3">
                          {alert.status === "ACTIVE" && (
                            <button
                              type="button"
                              disabled={updatingAlertId !== null}
                              onClick={() =>
                                void handleSafetyAlertTransition(
                                  alert.id,
                                  "ACKNOWLEDGED"
                                )
                              }
                              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent-blue px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] transition hover:opacity-95 disabled:opacity-50"
                            >
                              {updatingAlertId === alert.id
                                ? "Actualizando..."
                                : "Marcar en atención"}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={updatingAlertId !== null}
                            onClick={() =>
                              void handleSafetyAlertTransition(
                                alert.id,
                                "RESOLVED"
                              )
                            }
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-accent-green px-3.5 py-2 text-xs font-semibold text-brand-dark transition hover:opacity-95 disabled:opacity-50"
                          >
                            <Check size={14} />
                            {updatingAlertId === alert.id
                              ? "Actualizando..."
                              : "Marcar atendida"}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section id="privacy" className="scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
            <PanelHeading icon={<LockKeyhole size={20} />} title="Privacidad y permisos" />
            <p className="mt-3 text-xs leading-5 text-gray-500">
              Puedes cambiar estos permisos en cualquier momento. La información de las personas dependientes no será pública.
            </p>
            <div className="mt-5 space-y-3">
              <PermissionRow label="Compartir ubicación" detail="Solo se activará cuando exista autorización explícita y puede revocarse en cualquier momento." />
              <PermissionRow label="Acceso exclusivo del responsable" detail="Cada responsable solo puede consultar y editar los perfiles vinculados a su propia cuenta." />
              <PermissionRow label="Información sensible" detail="Los datos médicos y de apoyo son opcionales y están protegidos mediante políticas RLS." />
            </div>
          </section>
        </div>

        <section id="settings" className="mt-5 scroll-mt-20 rounded-2xl border border-brand-border bg-brand-panel p-6 sm:p-8">
          <PanelHeading icon={<Settings size={20} />} title="Configuración" />
          <p className="mt-3 text-sm leading-6 text-gray-400">
            Tu correo de acceso es <span className="text-white">{user?.email ?? "no disponible"}</span>. Tu cuenta opera con rol{" "}
            <span className="text-white">{responsibleRoleLabel}</span>.
          </p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-5 inline-flex items-center gap-2 rounded-lg border border-accent-red/30 px-4 py-3 text-sm text-accent-red transition hover:bg-accent-red/10"
          >
            <LogOut size={16} /> Cerrar sesión
          </button>
        </section>

        <section className="mt-5 flex gap-3 rounded-2xl border border-brand-border bg-brand-panel p-5 text-sm text-gray-400">
          <MapPin className="mt-0.5 shrink-0 text-accent-green" size={18} />
          <p>Las ubicaciones, rutas y alertas de personas dependientes se mostrarán aquí únicamente con autorización activa.</p>
        </section>
      </div>
    </main>
  );
}

function CategoryCard({
  active,
  disabled,
  icon,
  title,
  detail,
  onClick,
}: {
  active: boolean;
  disabled?: boolean;
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border p-4 text-left transition ${
        active
          ? "border-accent-green bg-accent-green/10 text-white"
          : "border-brand-border bg-brand-panel/50 text-gray-400 hover:border-gray-500"
      } disabled:cursor-not-allowed disabled:opacity-70`}
    >
      <span className={active ? "text-accent-green" : "text-gray-500"}>{icon}</span>
      <strong className="mt-2.5 block text-sm">{title}</strong>
      <span className="mt-1 block text-xs leading-5">{detail}</span>
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm text-gray-300">
      <span className="mb-2 block">
        {label}
        {required && (
          <span className="ml-1 text-accent-green" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <input
        required={required}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green"
      />
    </label>
  );
}

function TextArea({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block text-sm text-gray-300">
      <span className="mb-2 block">{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={3}
        className="w-full resize-y rounded-lg border border-brand-border bg-brand-dark px-3 py-3 text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green"
      />
    </label>
  );
}

function OptionGroup({
  title,
  options,
  selected,
  onToggle,
}: {
  title: string;
  options: ReadonlyArray<readonly [string, string]>;
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-brand-border bg-brand-panel/50 px-3 py-2 text-sm text-gray-300 hover:border-accent-green/60"
          >
            <input
              type="checkbox"
              checked={selected.includes(value)}
              onChange={() => onToggle(value)}
              className="h-4 w-4 accent-emerald-400"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-brand-border bg-brand-dark/40 px-3 py-3 text-sm text-gray-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 accent-accent-green"
      />
      {label}
    </label>
  );
}

function PanelHeading({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-accent-green">{icon}</span>
      <h2 className="font-display text-2xl text-white">{title}</h2>
    </div>
  );
}

function NavButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-gray-400 transition hover:bg-brand-panel hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
    >
      {icon}
      {label}
    </button>
  );
}

function SummaryCard({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: React.ReactNode }) {
  return (
    <article className="rounded-xl border border-brand-border bg-brand-panel p-4">
      <span className="text-accent-green">{icon}</span>
      <p className="mt-3 text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-semibold text-white">{value}</p>
      <p className="mt-1 text-[11px] text-gray-600">{detail}</p>
    </article>
  );
}

function PermissionRow({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex gap-3 rounded-lg border border-brand-border bg-brand-dark/40 p-3">
      <ShieldCheck className="mt-0.5 shrink-0 text-accent-green" size={16} />
      <div>
        <p className="text-xs font-medium text-white">{label}</p>
        <p className="mt-1 text-[11px] leading-4 text-gray-500">{detail}</p>
      </div>
    </div>
  );
}

function EmptyState({ icon, title, detail }: { icon?: React.ReactNode; title: string; detail: string }) {
  return (
    <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-5 text-center">
      {icon && <span className="mx-auto block w-fit text-gray-500">{icon}</span>}
      <p className="mt-2 text-sm font-medium text-white">{title}</p>
      <p className="mt-1 text-xs leading-5 text-gray-500">{detail}</p>
    </div>
  );
}
