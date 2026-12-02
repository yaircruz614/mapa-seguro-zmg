// ══════════════════════════════════════════════
//  src/lib/dependents.ts — Validación, vinculación, confirmación y acceso a perfiles dependientes
// ══════════════════════════════════════════════

export type DependentCategory = "STUDENT" | "ASSISTED";
export type ResponsibleRole = "PARENT" | "TUTOR";
export type RelationshipStatus = "PENDING" | "ACTIVE" | "PAUSED" | "REVOKED" | "REJECTED" | "EXPIRED";
export type ProfileConfirmationStatus = "INCOMPLETE" | "PENDING" | "ACTIVE";

export const BLOOD_TYPE_OPTIONS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

export const COMMUNICATION_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["written", "Prefiero comunicación escrita"],
  ["spoken", "Prefiero comunicación verbal"],
  ["call", "Prefiero llamadas telefónicas"],
  ["simple", "Necesito instrucciones sencillas"],
  ["time", "Necesito más tiempo para responder"],
];

export const ACCESSIBILITY_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["visual", "Apoyo visual"],
  ["auditory", "Apoyo auditivo"],
  ["mobility", "Apoyo para moverme"],
  ["speech", "Apoyo para comunicarme"],
  ["screen-reader", "Uso lector de pantalla"],
  ["large-controls", "Necesito controles grandes"],
];

export const MOBILITY_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["wheelchair", "Uso silla de ruedas"],
  ["cane", "Uso bastón o andadera"],
  ["stairs", "Tengo dificultad con escaleras"],
  ["accessible-routes", "Necesito rutas accesibles"],
  ["accompaniment", "Necesito acompañamiento"],
  ["orientation", "Puedo desorientarme"],
];

const ALLOWED_COMMUNICATION_KEYS = new Set(COMMUNICATION_OPTIONS.map(([key]) => key));
const ALLOWED_ACCESSIBILITY_KEYS = new Set(ACCESSIBILITY_OPTIONS.map(([key]) => key));
const ALLOWED_MOBILITY_KEYS = new Set(MOBILITY_OPTIONS.map(([key]) => key));
const ALLOWED_BLOOD_TYPES = new Set<string>(BLOOD_TYPE_OPTIONS);

export interface DependentFormValues {
  category: DependentCategory;
  fullName: string;
  preferredName: string;
  relationship: string;
  birthDate: string;
  city: string;
  contactPhone: string;
  bloodType: string;
  allergies: string;
  medications: string;
  medicalConditions: string;
  supportNeeds: string;
  emergencyNotes: string;
  educationLevel: string;
  communicationPreferences: string[];
  accessibilityNeeds: string[];
  mobilityNeeds: string[];
  orientationNotes: string;
}

export interface DependentSelfProfileInput {
  category: DependentCategory;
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
  communicationPreferences?: string[];
  accessibilityNeeds?: string[];
  mobilityNeeds?: string[];
  orientationNotes?: string;
}

export interface NormalizedDependentPayload {
  category: DependentCategory;
  fullName: string;
  preferredName: string | null;
  relationship: string;
  birthDate: string | null;
  city: string | null;
  contactPhone: string | null;
  bloodType: string | null;
  allergies: string | null;
  medications: string | null;
  medicalConditions: string | null;
  supportNeeds: string | null;
  emergencyNotes: string | null;
  educationLevel: string | null;
  communicationPreferences: string[];
  accessibilityNeeds: string[];
  mobilityNeeds: string[];
  orientationNotes: string | null;
}

export interface DependentRecord {
  id: string;
  dependentId: string;
  category: DependentCategory | null;
  relationship: string;
  status: RelationshipStatus;
  fullName: string;
  preferredName: string;
  displayName: string;
  birthDate: string;
  age: number | null;
  city: string;
  contactPhone: string;
  bloodType: string;
  allergies: string;
  medications: string;
  medicalConditions: string;
  supportNeeds: string;
  emergencyNotes: string;
  educationLevel: string;
  communicationPreferences: string[];
  accessibilityNeeds: string[];
  mobilityNeeds: string[];
  orientationNotes: string;
  profileStatus: ProfileConfirmationStatus;
  confirmedAt: string | null;
  requiresConfirmation: boolean;
}

export interface DependentMutationData {
  dependentId: string;
  relationshipId: string;
  role: DependentCategory;
  status: RelationshipStatus;
  profileStatus: ProfileConfirmationStatus;
}

export interface DependentLinkCodeData {
  code: string;
  expiresAt: string;
}

export interface DependentOperationResult<T> {
  data: T | null;
  error: string | null;
}

export interface QueryErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
}

export interface FilterBuilderLike<TRow = Record<string, unknown>>
  extends PromiseLike<{ data: TRow[] | null; error: QueryErrorLike | null }> {
  eq(column: string, value: unknown): FilterBuilderLike<TRow>;
  in(column: string, values: readonly string[]): FilterBuilderLike<TRow>;
  order(column: string, options?: { ascending?: boolean }): FilterBuilderLike<TRow>;
  maybeSingle(): PromiseLike<{ data: TRow | null; error: QueryErrorLike | null }>;
}

export interface DependentSupabaseClient {
  auth: {
    getUser(): Promise<{
      data: { user: { id: string } | null };
      error: QueryErrorLike | null;
    }>;
  };
  from(table: string): {
    select(columns: string): FilterBuilderLike;
    upsert?: (
      values: Record<string, unknown>,
      options?: { onConflict?: string }
    ) => PromiseLike<{ error: QueryErrorLike | null }>;
  };
  rpc(
    fn: string,
    args?: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: QueryErrorLike | null }>;
}

export function createEmptyDependentForm(
  category: DependentCategory = "STUDENT",
  defaultRelationship = ""
): DependentFormValues {
  return {
    category,
    fullName: "",
    preferredName: "",
    relationship: defaultRelationship,
    birthDate: "",
    city: "",
    contactPhone: "",
    bloodType: "",
    allergies: "",
    medications: "",
    medicalConditions: "",
    supportNeeds: "",
    emergencyNotes: "",
    educationLevel: "",
    communicationPreferences: [],
    accessibilityNeeds: [],
    mobilityNeeds: [],
    orientationNotes: "",
  };
}

export function isAuthorizedResponsibleRole(role: unknown): role is ResponsibleRole {
  return role === "PARENT" || role === "TUTOR";
}

export function isDependentCategory(value: unknown): value is DependentCategory {
  return value === "STUDENT" || value === "ASSISTED";
}

export function normalizeLinkCode(rawCode: string | null | undefined): string {
  return (rawCode ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function getDependentCategoryLabel(category: DependentCategory | null): string {
  if (category === "STUDENT") return "Menor / estudiante";
  if (category === "ASSISTED") return "Requiere asistencia";
  return "Persona dependiente";
}

export function calculateAgeFromBirthDate(
  birthDate: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [yearStr, monthStr, dayStr] = birthDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const parsed = new Date(year, month - 1, day);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  if (parsed > today) return null;

  let age = today.getFullYear() - parsed.getFullYear();
  const hasHadBirthdayThisYear =
    today.getMonth() > parsed.getMonth() ||
    (today.getMonth() === parsed.getMonth() && today.getDate() >= parsed.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;

  return age >= 0 ? age : null;
}

export function validateDependentInput(
  input: DependentFormValues,
  referenceDate: Date = new Date()
): { valid: true; normalized: NormalizedDependentPayload } | { valid: false; error: string } {
  if (!input || !isDependentCategory(input.category)) {
    return { valid: false, error: "Selecciona si se trata de un menor/estudiante o una persona que requiere asistencia." };
  }

  const fullName = (input.fullName ?? "").trim();
  if (fullName.length < 2) {
    return { valid: false, error: "Escribe el nombre completo de la persona dependiente." };
  }
  if (fullName.length > 160) {
    return { valid: false, error: "El nombre completo no debe exceder 160 caracteres." };
  }

  const relationship = (input.relationship ?? "").trim();
  if (!relationship) {
    return { valid: false, error: "Indica el vínculo o parentesco con la persona dependiente." };
  }
  if (relationship.length > 80) {
    return { valid: false, error: "El vínculo o parentesco no debe exceder 80 caracteres." };
  }

  const birthDate = (input.birthDate ?? "").trim();
  if (input.category === "STUDENT" && !birthDate) {
    return { valid: false, error: "La fecha de nacimiento es obligatoria para registrar un menor o estudiante." };
  }

  if (birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      return { valid: false, error: "Ingresa una fecha de nacimiento válida." };
    }
    const [yearStr, monthStr, dayStr] = birthDate.split("-");
    const parsed = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
    const today = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate()
    );
    if (
      Number.isNaN(parsed.getTime()) ||
      Number(yearStr) < 1900 ||
      parsed.getFullYear() !== Number(yearStr) ||
      parsed.getMonth() !== Number(monthStr) - 1 ||
      parsed.getDate() !== Number(dayStr)
    ) {
      return { valid: false, error: "Ingresa una fecha de nacimiento válida." };
    }
    if (parsed > today) {
      return { valid: false, error: "La fecha de nacimiento no puede estar en el futuro." };
    }

    const age = calculateAgeFromBirthDate(birthDate, referenceDate);
    if (input.category === "STUDENT" && (age === null || age >= 18)) {
      return { valid: false, error: "La fecha de nacimiento debe corresponder a una persona menor de 18 años." };
    }
  }

  const contactPhone = (input.contactPhone ?? "").trim();
  if (contactPhone && !/^[0-9+\s()-]{7,20}$/.test(contactPhone)) {
    return { valid: false, error: "Escribe un teléfono de contacto válido (de 7 a 20 dígitos) o déjalo vacío." };
  }

  const bloodType = (input.bloodType ?? "").trim();
  if (bloodType && !ALLOWED_BLOOD_TYPES.has(bloodType)) {
    return { valid: false, error: "Selecciona un tipo de sangre válido." };
  }

  const communicationPreferences =
    input.category === "ASSISTED"
      ? sanitizeOptionList(input.communicationPreferences, ALLOWED_COMMUNICATION_KEYS)
      : [];
  const accessibilityNeeds =
    input.category === "ASSISTED"
      ? sanitizeOptionList(input.accessibilityNeeds, ALLOWED_ACCESSIBILITY_KEYS)
      : [];
  const mobilityNeeds =
    input.category === "ASSISTED"
      ? sanitizeOptionList(input.mobilityNeeds, ALLOWED_MOBILITY_KEYS)
      : [];

  if (
    input.category === "ASSISTED" &&
    (!Array.isArray(input.communicationPreferences) ||
      !Array.isArray(input.accessibilityNeeds) ||
      !Array.isArray(input.mobilityNeeds) ||
      communicationPreferences === null ||
      accessibilityNeeds === null ||
      mobilityNeeds === null)
  ) {
    return { valid: false, error: "Las opciones de comunicación, accesibilidad o movilidad contienen valores no válidos." };
  }

  return {
    valid: true,
    normalized: {
      category: input.category,
      fullName,
      preferredName: toNullableText(input.preferredName, 120),
      relationship,
      birthDate: birthDate || null,
      city: toNullableText(input.city, 120),
      contactPhone: contactPhone || null,
      bloodType: bloodType || null,
      allergies: toNullableText(input.allergies, 500),
      medications: toNullableText(input.medications, 500),
      medicalConditions: toNullableText(input.medicalConditions, 500),
      supportNeeds: toNullableText(input.supportNeeds, 500),
      emergencyNotes: toNullableText(input.emergencyNotes, 500),
      educationLevel: input.category === "STUDENT" ? toNullableText(input.educationLevel, 100) : null,
      communicationPreferences: communicationPreferences ?? [],
      accessibilityNeeds: accessibilityNeeds ?? [],
      mobilityNeeds: mobilityNeeds ?? [],
      orientationNotes: input.category === "ASSISTED" ? toNullableText(input.orientationNotes, 500) : null,
    },
  };
}

export async function saveOwnDependentProfileForSession(
  client: DependentSupabaseClient,
  input: DependentSelfProfileInput,
  referenceDate: Date = new Date()
): Promise<DependentOperationResult<{ profileStatus: ProfileConfirmationStatus }>> {
  const { data: authData, error: authError } = await client.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    return { data: null, error: "Tu sesión expiró o no es válida. Inicia sesión nuevamente." };
  }

  const { data: userRow, error: userError } = await client
    .from("users")
    .select("id, role, is_suspended")
    .eq("id", userId)
    .maybeSingle();

  if (userError || !userRow || userRow.is_suspended === true || userRow.role !== input.category) {
    return { data: null, error: "No tienes autorización para guardar este perfil." };
  }

  const validation = validateDependentInput(
    {
      category: input.category,
      fullName: input.fullName,
      preferredName: input.preferredName,
      relationship: "Autocaptura",
      birthDate: input.birthDate,
      city: input.city,
      contactPhone: input.contactPhone,
      bloodType: input.bloodType,
      allergies: input.allergies,
      medications: input.medications,
      medicalConditions: input.medicalConditions,
      supportNeeds: input.supportNeeds,
      emergencyNotes: input.emergencyNotes,
      educationLevel: "",
      communicationPreferences: input.communicationPreferences ?? [],
      accessibilityNeeds: input.accessibilityNeeds ?? [],
      mobilityNeeds: input.mobilityNeeds ?? [],
      orientationNotes: input.orientationNotes ?? "",
    },
    referenceDate
  );

  if (!validation.valid) {
    return { data: null, error: validation.error };
  }

  const payload = validation.normalized;
  const tableName = payload.category === "STUDENT" ? "student_profiles" : "assisted_profiles";
  const tableApi = client.from(tableName);
  if (!tableApi.upsert) {
    return { data: null, error: "Operación de escritura no disponible en el cliente." };
  }

  const values: Record<string, unknown> =
    payload.category === "STUDENT"
      ? {
          user_id: userId,
          full_name: payload.fullName,
          preferred_name: payload.preferredName,
          birth_date: payload.birthDate,
          city: payload.city,
          contact_phone: payload.contactPhone,
          blood_type: payload.bloodType,
          allergies: payload.allergies,
          medications: payload.medications,
          medical_conditions: payload.medicalConditions,
          support_needs: payload.supportNeeds,
          emergency_notes: payload.emergencyNotes,
          profile_status: "PENDING",
        }
      : {
          user_id: userId,
          full_name: payload.fullName,
          preferred_name: payload.preferredName,
          birth_date: payload.birthDate,
          city: payload.city,
          contact_phone: payload.contactPhone,
          blood_type: payload.bloodType,
          allergies: payload.allergies,
          medications: payload.medications,
          medical_conditions: payload.medicalConditions,
          support_needs: payload.supportNeeds,
          emergency_notes: payload.emergencyNotes,
          communication_preferences: payload.communicationPreferences,
          accessibility_needs: payload.accessibilityNeeds,
          mobility_needs: payload.mobilityNeeds,
          orientation_notes: payload.orientationNotes,
          profile_status: "PENDING",
        };

  const { error: saveError } = await tableApi.upsert(values, { onConflict: "user_id" });
  if (saveError) {
    return { data: null, error: "No se pudo guardar tu perfil. Inténtalo nuevamente." };
  }

  return { data: { profileStatus: "PENDING" }, error: null };
}

export async function generateDependentLinkCodeForSession(
  client: DependentSupabaseClient,
  ttlMinutes = 20
): Promise<DependentOperationResult<DependentLinkCodeData>> {
  const { data: authData, error: authError } = await client.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    return { data: null, error: "Debes iniciar sesión para generar un código de vinculación." };
  }

  const safeTtl = Math.max(5, Math.min(30, Math.trunc(ttlMinutes || 20)));
  const { data, error } = await client.rpc("generate_dependent_link_code", {
    p_ttl_minutes: safeTtl,
  });
  if (error) {
    return { data: null, error: formatDependentRpcError(error, "link") };
  }

  if (!data || typeof data !== "object") {
    return { data: null, error: "No se pudo generar el código de vinculación." };
  }

  const record = data as Record<string, unknown>;
  const code = asString(record.code);
  const expiresAt = asString(record.expires_at);
  if (!code || !expiresAt) {
    return { data: null, error: "La respuesta del código de vinculación no fue válida." };
  }

  return { data: { code, expiresAt }, error: null };
}

export async function redeemDependentLinkCodeForSession(
  client: DependentSupabaseClient,
  rawCode: string,
  relationship: string
): Promise<DependentOperationResult<DependentMutationData>> {
  const authCheck = await verifyAuthenticatedResponsible(client);
  if (authCheck.error || !authCheck.userId) {
    return { data: null, error: authCheck.error ?? "No autorizado." };
  }

  const cleanCode = normalizeLinkCode(rawCode);
  if (cleanCode.length !== 8) {
    return { data: null, error: "Ingresa un código de vinculación válido de 8 caracteres." };
  }

  const trimmedRelationship = (relationship ?? "").trim();
  if (!trimmedRelationship) {
    return { data: null, error: "Indica el vínculo o parentesco con la persona dependiente." };
  }
  if (trimmedRelationship.length > 80) {
    return { data: null, error: "El vínculo o parentesco no debe exceder 80 caracteres." };
  }

  const { data, error } = await client.rpc("redeem_dependent_link_code", {
    p_link_code: cleanCode,
    p_relationship: trimmedRelationship,
  });

  if (error) {
    return { data: null, error: formatDependentRpcError(error, "link") };
  }

  const parsed = parseMutationResponse(data, "STUDENT");
  if (!parsed) {
    return { data: null, error: "La respuesta al vincular el perfil no fue válida." };
  }

  return { data: parsed, error: null };
}

export async function confirmDependentForSession(
  client: DependentSupabaseClient,
  dependentId: string
): Promise<DependentOperationResult<DependentMutationData>> {
  const trimmedId = (dependentId ?? "").trim();
  if (!trimmedId) {
    return { data: null, error: "Perfil dependiente no válido." };
  }

  const authCheck = await verifyAuthenticatedResponsible(client);
  if (authCheck.error || !authCheck.userId) {
    return { data: null, error: authCheck.error ?? "No autorizado." };
  }

  const { data: ownership, error: ownershipError } = await client
    .from("guardian_relationships")
    .select("id, dependent_id, status")
    .eq("responsible_id", authCheck.userId)
    .eq("dependent_id", trimmedId)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (ownershipError || !ownership) {
    return {
      data: null,
      error: "No tienes autorización para confirmar o consultar este perfil dependiente.",
    };
  }

  const { data, error } = await client.rpc("confirm_dependent_profile", {
    p_dependent_id: trimmedId,
  });

  if (error) {
    return { data: null, error: formatDependentRpcError(error, "confirm") };
  }

  const parsed = parseMutationResponse(data, "STUDENT");
  if (!parsed) {
    return { data: null, error: "La respuesta al confirmar el perfil dependiente no fue válida." };
  }

  return { data: parsed, error: null };
}

export async function loadResponsibleDependents(
  client: Pick<DependentSupabaseClient, "from">,
  responsibleUserId: string,
  referenceDate: Date = new Date()
): Promise<DependentOperationResult<DependentRecord[]>> {
  if (!responsibleUserId) {
    return { data: [], error: null };
  }

  const { data: relationshipRows, error: relationshipError } = await client
    .from("guardian_relationships")
    .select("id, dependent_id, relationship, status")
    .eq("responsible_id", responsibleUserId)
    .order("created_at", { ascending: false });

  if (relationshipError) {
    return {
      data: null,
      error: "No se pudieron cargar las personas vinculadas a tu cuenta.",
    };
  }

  const rows = relationshipRows ?? [];
  if (rows.length === 0) {
    return { data: [], error: null };
  }

  const dependentIds = Array.from(
    new Set(
      rows
        .map((row) => asString(row.dependent_id))
        .filter((id): id is string => Boolean(id))
    )
  );

  const [
    { data: userRows, error: usersError },
    { data: studentRows, error: studentsError },
    { data: assistedRows, error: assistedError },
  ] = await Promise.all([
    client.from("users").select("id, role").in("id", dependentIds),
    client
      .from("student_profiles")
      .select(
        "user_id, full_name, preferred_name, birth_date, city, contact_phone, blood_type, allergies, medications, medical_conditions, support_needs, emergency_notes, education_level, profile_status"
      )
      .in("user_id", dependentIds),
    client
      .from("assisted_profiles")
      .select(
        "user_id, full_name, preferred_name, birth_date, city, contact_phone, blood_type, allergies, medications, medical_conditions, support_needs, emergency_notes, communication_preferences, accessibility_needs, mobility_needs, orientation_notes, profile_status"
      )
      .in("user_id", dependentIds),
  ]);

  if (usersError || studentsError || assistedError) {
    return {
      data: null,
      error: "No se pudieron consultar los perfiles de tus dependientes.",
    };
  }

  const roleById = new Map<string, DependentCategory>();
  for (const row of userRows ?? []) {
    const id = asString(row.id);
    if (id && isDependentCategory(row.role)) {
      roleById.set(id, row.role);
    }
  }

  const studentById = new Map<string, Record<string, unknown>>();
  for (const row of studentRows ?? []) {
    const id = asString(row.user_id);
    if (id) studentById.set(id, row);
  }

  const assistedById = new Map<string, Record<string, unknown>>();
  for (const row of assistedRows ?? []) {
    const id = asString(row.user_id);
    if (id) assistedById.set(id, row);
  }

  const records: DependentRecord[] = rows.map((rel) => {
    const dependentId = asString(rel.dependent_id) ?? "";
    const student = studentById.get(dependentId);
    const assisted = assistedById.get(dependentId);
    const inferredCategory: DependentCategory | null =
      roleById.get(dependentId) ?? (student ? "STUDENT" : assisted ? "ASSISTED" : null);
    const profile = inferredCategory === "STUDENT" ? student : inferredCategory === "ASSISTED" ? assisted : student ?? assisted;

    const fullName = asString(profile?.full_name) ?? "";
    const preferredName = asString(profile?.preferred_name) ?? "";
    const birthDate = asString(profile?.birth_date) ?? "";
    const displayName = preferredName || fullName || "Persona dependiente";
    const relationshipStatus = parseRelationshipStatus(rel.status);
    const profileStatus = parseProfileStatus(profile?.profile_status);
    const confirmedAt = asString(profile?.confirmed_at);

    return {
      id: asString(rel.id) ?? dependentId,
      dependentId,
      category: inferredCategory,
      relationship: asString(rel.relationship) ?? "",
      status: relationshipStatus,
      fullName,
      preferredName,
      displayName,
      birthDate,
      age: calculateAgeFromBirthDate(birthDate, referenceDate),
      city: asString(profile?.city) ?? "",
      contactPhone: asString(profile?.contact_phone) ?? "",
      bloodType: asString(profile?.blood_type) ?? "",
      allergies: asString(profile?.allergies) ?? "",
      medications: asString(profile?.medications) ?? "",
      medicalConditions: asString(profile?.medical_conditions) ?? "",
      supportNeeds: asString(profile?.supportNeeds ?? profile?.support_needs) ?? "",
      emergencyNotes: asString(profile?.emergency_notes) ?? "",
      educationLevel: asString(student?.education_level) ?? "",
      communicationPreferences: toStringArray(assisted?.communication_preferences),
      accessibilityNeeds: toStringArray(assisted?.accessibility_needs),
      mobilityNeeds: toStringArray(assisted?.mobility_needs),
      orientationNotes: asString(assisted?.orientation_notes) ?? "",
      profileStatus,
      confirmedAt,
      requiresConfirmation: relationshipStatus === "ACTIVE" && profileStatus !== "ACTIVE",
    };
  });

  return { data: records, error: null };
}

export async function registerDependentForSession(
  client: DependentSupabaseClient,
  input: DependentFormValues,
  referenceDate: Date = new Date()
): Promise<DependentOperationResult<DependentMutationData>> {
  const authCheck = await verifyAuthenticatedResponsible(client);
  if (authCheck.error || !authCheck.userId) {
    return { data: null, error: authCheck.error ?? "No autorizado." };
  }

  const validation = validateDependentInput(input, referenceDate);
  if (!validation.valid) {
    return { data: null, error: validation.error };
  }

  const payload = validation.normalized;
  const { data, error } = await client.rpc("create_dependent_profile", {
    p_dependent_role: payload.category,
    p_full_name: payload.fullName,
    p_relationship: payload.relationship,
    p_preferred_name: payload.preferredName,
    p_birth_date: payload.birthDate,
    p_city: payload.city,
    p_contact_phone: payload.contactPhone,
    p_blood_type: payload.bloodType,
    p_allergies: payload.allergies,
    p_medications: payload.medications,
    p_medical_conditions: payload.medicalConditions,
    p_support_needs: payload.supportNeeds,
    p_emergency_notes: payload.emergencyNotes,
    p_education_level: payload.educationLevel,
    p_communication_preferences: payload.communicationPreferences,
    p_accessibility_needs: payload.accessibilityNeeds,
    p_mobility_needs: payload.mobilityNeeds,
    p_orientation_notes: payload.orientationNotes,
  });

  if (error) {
    return { data: null, error: formatDependentRpcError(error, "create") };
  }

  const parsed = parseMutationResponse(data, payload.category);
  if (!parsed) {
    return { data: null, error: "La respuesta al registrar el perfil dependiente no fue válida." };
  }

  return { data: parsed, error: null };
}

export async function updateDependentForSession(
  client: DependentSupabaseClient,
  dependentId: string,
  input: DependentFormValues,
  referenceDate: Date = new Date()
): Promise<DependentOperationResult<DependentMutationData>> {
  const trimmedId = (dependentId ?? "").trim();
  if (!trimmedId) {
    return { data: null, error: "Perfil dependiente no válido." };
  }

  const authCheck = await verifyAuthenticatedResponsible(client);
  if (authCheck.error || !authCheck.userId) {
    return { data: null, error: authCheck.error ?? "No autorizado." };
  }

  // Verificar que el dependiente pertenezca activamente al responsable autenticado
  const { data: ownership, error: ownershipError } = await client
    .from("guardian_relationships")
    .select("id, dependent_id, status")
    .eq("responsible_id", authCheck.userId)
    .eq("dependent_id", trimmedId)
    .eq("status", "ACTIVE")
    .maybeSingle();

  if (ownershipError || !ownership) {
    return {
      data: null,
      error: "No tienes autorización para consultar o modificar este perfil dependiente.",
    };
  }

  const { data: dependentUser, error: dependentUserError } = await client
    .from("users")
    .select("id, role")
    .eq("id", trimmedId)
    .maybeSingle();

  if (dependentUserError || !dependentUser || !isDependentCategory(dependentUser.role)) {
    return {
      data: null,
      error: "No se encontró un perfil dependiente válido asociado a tu cuenta.",
    };
  }

  const validation = validateDependentInput(
    { ...input, category: dependentUser.role },
    referenceDate
  );
  if (!validation.valid) {
    return { data: null, error: validation.error };
  }

  const payload = validation.normalized;
  const { data, error } = await client.rpc("update_dependent_profile", {
    p_dependent_id: trimmedId,
    p_full_name: payload.fullName,
    p_relationship: payload.relationship,
    p_preferred_name: payload.preferredName,
    p_birth_date: payload.birthDate,
    p_city: payload.city,
    p_contact_phone: payload.contactPhone,
    p_blood_type: payload.bloodType,
    p_allergies: payload.allergies,
    p_medications: payload.medications,
    p_medical_conditions: payload.medicalConditions,
    p_support_needs: payload.supportNeeds,
    p_emergency_notes: payload.emergencyNotes,
    p_education_level: payload.educationLevel,
    p_communication_preferences: payload.communicationPreferences,
    p_accessibility_needs: payload.accessibilityNeeds,
    p_mobility_needs: payload.mobilityNeeds,
    p_orientation_notes: payload.orientationNotes,
  });

  if (error) {
    return { data: null, error: formatDependentRpcError(error, "update") };
  }

  const parsed = parseMutationResponse(data, dependentUser.role);
  if (!parsed) {
    return { data: null, error: "La respuesta al actualizar el perfil dependiente no fue válida." };
  }

  return { data: parsed, error: null };
}

async function verifyAuthenticatedResponsible(
  client: DependentSupabaseClient
): Promise<{ userId: string | null; role: ResponsibleRole | null; error: string | null }> {
  const { data: authData, error: authError } = await client.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    return {
      userId: null,
      role: null,
      error: "Tu sesión expiró o no es válida. Inicia sesión nuevamente.",
    };
  }

  const { data: userRow, error: userError } = await client
    .from("users")
    .select("id, role, is_suspended")
    .eq("id", userId)
    .maybeSingle();

  if (userError || !userRow) {
    return {
      userId: null,
      role: null,
      error: "No se pudo verificar tu perfil de responsable.",
    };
  }

  if (userRow.is_suspended === true) {
    return {
      userId: null,
      role: null,
      error: "Tu cuenta está suspendida y no puede realizar esta acción.",
    };
  }

  if (!isAuthorizedResponsibleRole(userRow.role)) {
    return {
      userId: null,
      role: null,
      error: "Solo una cuenta con rol de padre, madre o tutor responsable puede gestionar dependientes.",
    };
  }

  return { userId, role: userRow.role, error: null };
}

function sanitizeOptionList(values: unknown, allowed: Set<string>): string[] | null {
  if (!Array.isArray(values)) return null;
  const unique = new Set<string>();
  for (const item of values) {
    if (typeof item !== "string" || !allowed.has(item)) {
      return null;
    }
    unique.add(item);
  }
  return Array.from(unique);
}

function toNullableText(value: string | undefined | null, maxLength: number): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function parseRelationshipStatus(value: unknown): RelationshipStatus {
  if (
    value === "PENDING" ||
    value === "ACTIVE" ||
    value === "PAUSED" ||
    value === "REVOKED" ||
    value === "REJECTED" ||
    value === "EXPIRED"
  ) {
    return value;
  }
  return "PENDING";
}

function parseProfileStatus(value: unknown): ProfileConfirmationStatus {
  if (value === "ACTIVE" || value === "PENDING" || value === "INCOMPLETE") {
    return value;
  }
  return "INCOMPLETE";
}

function parseMutationResponse(
  raw: unknown,
  fallbackRole: DependentCategory
): DependentMutationData | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const dependentId = asString(record.dependent_id);
  const relationshipId = asString(record.relationship_id);
  if (!dependentId || !relationshipId) return null;
  const role = isDependentCategory(record.role) ? record.role : fallbackRole;
  const status = parseRelationshipStatus(record.status);
  const profileStatus = record.profile_status ? parseProfileStatus(record.profile_status) : "ACTIVE";
  return { dependentId, relationshipId, role, status, profileStatus };
}

function getConfiguredSupabaseHost(): string | null {
  try {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!rawUrl) return null;
    return new URL(rawUrl).host;
  } catch {
    return null;
  }
}

function formatDependentRpcError(
  error: QueryErrorLike,
  mode: "create" | "update" | "link" | "confirm"
): string {
  const message = (error.message ?? "").trim();
  const details = (error.details ?? "").trim();
  const hint = (error.hint ?? "").trim();
  const code = (error.code ?? "").trim();
  const normalized = message.toLowerCase();

  if (
    normalized.includes("could not find the function") ||
    normalized.includes("in the schema cache") ||
    code === "PGRST202"
  ) {
    const host = getConfiguredSupabaseHost();
    const projectHint = host ? ` en el proyecto conectado (${host})` : "";
    const extraDiag = [code ? `código ${code}` : "", details, hint]
      .filter(Boolean)
      .join(" · ");
    return `Supabase no encontró la función RPC${projectHint}${extraDiag ? ` [${extraDiag}]` : ""}. Ejecuta la migración 202612010001_fix_link_code_rpc_postgrest.sql en el SQL Editor de ese mismo proyecto.`;
  }

  if (error.code === "42501" || normalized.includes("permisos") || normalized.includes("autorización")) {
    return message || "No tienes autorización para realizar esta operación.";
  }

  if (error.code === "22023") {
    return message;
  }

  if (message) {
    return message;
  }

  if (mode === "link") {
    return "No se pudo completar la operación de vinculación. Verifica tu sesión e inténtalo nuevamente.";
  }
  if (mode === "confirm") {
    return "No se pudo confirmar la información del perfil dependiente. Inténtalo nuevamente.";
  }

  return mode === "create"
    ? "No se pudo registrar a la persona dependiente en Supabase. Revisa los datos e inténtalo nuevamente."
    : "No se pudo actualizar la información de la persona dependiente. Inténtalo nuevamente.";
}
