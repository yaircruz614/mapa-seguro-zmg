import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  calculateAgeFromBirthDate,
  createEmptyDependentForm,
  isAuthorizedResponsibleRole,
  loadResponsibleDependents,
  registerDependentForSession,
  updateDependentForSession,
  validateDependentInput,
} from "../src/lib/dependents.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXED_TODAY = new Date(2026, 10, 26); // 2026-11-26

/**
 * Simulador transaccional en memoria de las tablas, políticas RLS y funciones RPC
 * definidas en las migraciones de Supabase (incluyendo 202611260001_dependent_onboarding.sql).
 */
function createMockSupabaseEnvironment() {
  const db = {
    authUsers: new Map(), // auth.users (credenciales de acceso)
    users: new Map(), // public.users
    guardianRelationships: new Map(), // public.guardian_relationships
    studentProfiles: new Map(), // public.student_profiles
    assistedProfiles: new Map(), // public.assisted_profiles
    locationShares: new Map(), // public.location_shares
    failNextProfileWrite: false,
  };

  function seedAuthAccount(id, role, { isSuspended = false } = {}) {
    db.authUsers.set(id, { id, email: `${id}@example.com` });
    db.users.set(id, {
      id,
      auth_user_id: id,
      created_by_responsible_id: null,
      role,
      is_suspended: isSuspended,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  function isResponsibleUser(userId) {
    if (!userId) return false;
    const row = db.users.get(userId);
    return Boolean(
      row &&
        (row.role === "PARENT" || row.role === "TUTOR") &&
        row.is_suspended !== true
    );
  }

  function hasActiveRelationship(responsibleId, dependentId) {
    for (const rel of db.guardianRelationships.values()) {
      if (
        rel.responsible_id === responsibleId &&
        rel.dependent_id === dependentId &&
        rel.status === "ACTIVE"
      ) {
        return true;
      }
    }
    return false;
  }

  function getVisibleRowsForSession(table, sessionUserId) {
    if (!sessionUserId) return [];

    if (table === "users") {
      return Array.from(db.users.values()).filter(
        (row) =>
          row.id === sessionUserId ||
          (isResponsibleUser(sessionUserId) && hasActiveRelationship(sessionUserId, row.id))
      );
    }

    if (table === "guardian_relationships") {
      return Array.from(db.guardianRelationships.values()).filter(
        (row) =>
          (row.responsible_id === sessionUserId && isResponsibleUser(sessionUserId)) ||
          row.dependent_id === sessionUserId
      );
    }

    if (table === "student_profiles") {
      return Array.from(db.studentProfiles.values()).filter(
        (row) =>
          row.user_id === sessionUserId ||
          (isResponsibleUser(sessionUserId) && hasActiveRelationship(sessionUserId, row.user_id))
      );
    }

    if (table === "assisted_profiles") {
      return Array.from(db.assistedProfiles.values()).filter(
        (row) =>
          row.user_id === sessionUserId ||
          (isResponsibleUser(sessionUserId) && hasActiveRelationship(sessionUserId, row.user_id))
      );
    }

    if (table === "location_shares") {
      return Array.from(db.locationShares.values()).filter(
        (row) =>
          row.dependent_id === sessionUserId ||
          (row.responsible_id === sessionUserId &&
            row.status === "ACTIVE" &&
            row.is_enabled === true &&
            hasActiveRelationship(sessionUserId, row.dependent_id))
      );
    }

    return [];
  }

  function createSessionClient(sessionUserId) {
    return {
      auth: {
        async getUser() {
          if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
            return { data: { user: null }, error: { message: "Not authenticated" } };
          }
          return { data: { user: { id: sessionUserId } }, error: null };
        },
      },
      from(table) {
        return {
          select() {
            const filters = [];
            let orderBy = null;

            const execute = async () => {
              let rows = getVisibleRowsForSession(table, sessionUserId).map((r) => ({ ...r }));
              for (const filter of filters) {
                rows = rows.filter(filter);
              }
              if (orderBy) {
                const { column, ascending } = orderBy;
                rows.sort((a, b) => {
                  const left = String(a[column] ?? "");
                  const right = String(b[column] ?? "");
                  return ascending ? left.localeCompare(right) : right.localeCompare(left);
                });
              }
              return { data: rows, error: null };
            };

            const builder = {
              eq(column, value) {
                filters.push((row) => row[column] === value);
                return builder;
              },
              in(column, values) {
                const set = new Set(values);
                filters.push((row) => set.has(row[column]));
                return builder;
              },
              order(column, options = {}) {
                orderBy = { column, ascending: options.ascending !== false };
                return builder;
              },
              async maybeSingle() {
                const res = await execute();
                return { data: res.data[0] ?? null, error: null };
              },
              then(onFulfilled, onRejected) {
                return execute().then(onFulfilled, onRejected);
              },
            };

            return builder;
          },
        };
      },
      async rpc(fn, args = {}) {
        if (fn === "create_dependent_profile") {
          return runCreateDependentRpc(sessionUserId, args);
        }
        if (fn === "update_dependent_profile") {
          return runUpdateDependentRpc(sessionUserId, args);
        }
        return { data: null, error: { code: "PGRST202", message: `Unknown RPC ${fn}` } };
      },
    };
  }

  function snapshotDb() {
    return {
      users: new Map(db.users),
      guardianRelationships: new Map(db.guardianRelationships),
      studentProfiles: new Map(db.studentProfiles),
      assistedProfiles: new Map(db.assistedProfiles),
      locationShares: new Map(db.locationShares),
    };
  }

  function restoreSnapshot(snap) {
    db.users = snap.users;
    db.guardianRelationships = snap.guardianRelationships;
    db.studentProfiles = snap.studentProfiles;
    db.assistedProfiles = snap.assistedProfiles;
    db.locationShares = snap.locationShares;
  }

  function runCreateDependentRpc(sessionUserId, args) {
    if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "Debes iniciar sesión para registrar una persona dependiente." } };
    }
    if (!isResponsibleUser(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "No tienes permisos para registrar personas dependientes." } };
    }

    const snap = snapshotDb();
    try {
      const role = args.p_dependent_role;
      const fullName = String(args.p_full_name ?? "").trim();
      const relationship = String(args.p_relationship ?? "").trim();
      if ((role !== "STUDENT" && role !== "ASSISTED") || fullName.length < 2 || !relationship) {
        return { data: null, error: { code: "22023", message: "Datos obligatorios incompletos." } };
      }

      const dependentId = crypto.randomUUID();
      const relationshipId = crypto.randomUUID();
      const now = new Date().toISOString();

      // 1. Insert en public.users SIN crear cuenta en auth.users
      db.users.set(dependentId, {
        id: dependentId,
        auth_user_id: null,
        created_by_responsible_id: sessionUserId,
        role,
        is_suspended: false,
        created_at: now,
        updated_at: now,
      });

      // 2. Insert en public.guardian_relationships
      db.guardianRelationships.set(relationshipId, {
        id: relationshipId,
        responsible_id: sessionUserId,
        dependent_id: dependentId,
        relationship,
        status: "ACTIVE",
        created_by: sessionUserId,
        created_at: now,
        updated_at: now,
      });

      if (db.failNextProfileWrite) {
        db.failNextProfileWrite = false;
        throw new Error("Simulated database constraint failure");
      }

      // 3. Insert en student_profiles o assisted_profiles (NUNCA en location_shares)
      if (role === "STUDENT") {
        db.studentProfiles.set(dependentId, {
          user_id: dependentId,
          parent_id: sessionUserId,
          full_name: fullName,
          preferred_name: args.p_preferred_name ?? null,
          birth_date: args.p_birth_date ?? null,
          city: args.p_city ?? null,
          contact_phone: args.p_contact_phone ?? null,
          blood_type: args.p_blood_type ?? null,
          allergies: args.p_allergies ?? null,
          medications: args.p_medications ?? null,
          medical_conditions: args.p_medical_conditions ?? null,
          support_needs: args.p_support_needs ?? null,
          emergency_notes: args.p_emergency_notes ?? null,
          education_level: args.p_education_level ?? null,
          profile_status: "ACTIVE",
        });
      } else {
        db.assistedProfiles.set(dependentId, {
          user_id: dependentId,
          full_name: fullName,
          preferred_name: args.p_preferred_name ?? null,
          birth_date: args.p_birth_date ?? null,
          city: args.p_city ?? null,
          contact_phone: args.p_contact_phone ?? null,
          blood_type: args.p_blood_type ?? null,
          allergies: args.p_allergies ?? null,
          medications: args.p_medications ?? null,
          medical_conditions: args.p_medical_conditions ?? null,
          support_needs: args.p_support_needs ?? null,
          emergency_notes: args.p_emergency_notes ?? null,
          communication_preferences: args.p_communication_preferences ?? [],
          accessibility_needs: args.p_accessibility_needs ?? [],
          mobility_needs: args.p_mobility_needs ?? [],
          orientation_notes: args.p_orientation_notes ?? null,
          profile_status: "ACTIVE",
          created_at: now,
          updated_at: now,
        });
      }

      return {
        data: {
          dependent_id: dependentId,
          relationship_id: relationshipId,
          role,
          status: "ACTIVE",
        },
        error: null,
      };
    } catch (err) {
      restoreSnapshot(snap);
      return { data: null, error: { code: "XX000", message: err.message } };
    }
  }

  function runUpdateDependentRpc(sessionUserId, args) {
    if (!sessionUserId || !isResponsibleUser(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "No tienes permisos para actualizar personas dependientes." } };
    }

    const dependentId = args.p_dependent_id;
    let targetRel = null;
    for (const rel of db.guardianRelationships.values()) {
      if (
        rel.responsible_id === sessionUserId &&
        rel.dependent_id === dependentId &&
        rel.status === "ACTIVE"
      ) {
        targetRel = rel;
        break;
      }
    }

    if (!targetRel) {
      return { data: null, error: { code: "42501", message: "No tienes autorización sobre este perfil dependiente." } };
    }

    const userRow = db.users.get(dependentId);
    targetRel.relationship = args.p_relationship;
    targetRel.updated_at = new Date().toISOString();

    if (userRow.role === "STUDENT") {
      const existing = db.studentProfiles.get(dependentId);
      db.studentProfiles.set(dependentId, {
        ...existing,
        full_name: args.p_full_name,
        preferred_name: args.p_preferred_name ?? null,
        birth_date: args.p_birth_date ?? null,
        city: args.p_city ?? null,
        contact_phone: args.p_contact_phone ?? null,
        blood_type: args.p_blood_type ?? null,
        allergies: args.p_allergies ?? null,
        medications: args.p_medications ?? null,
        medical_conditions: args.p_medical_conditions ?? null,
        support_needs: args.p_support_needs ?? null,
        emergency_notes: args.p_emergency_notes ?? null,
        education_level: args.p_education_level ?? null,
      });
    } else {
      const existing = db.assistedProfiles.get(dependentId);
      db.assistedProfiles.set(dependentId, {
        ...existing,
        full_name: args.p_full_name,
        preferred_name: args.p_preferred_name ?? null,
        birth_date: args.p_birth_date ?? null,
        city: args.p_city ?? null,
        contact_phone: args.p_contact_phone ?? null,
        blood_type: args.p_blood_type ?? null,
        allergies: args.p_allergies ?? null,
        medications: args.p_medications ?? null,
        medical_conditions: args.p_medical_conditions ?? null,
        support_needs: args.p_support_needs ?? null,
        emergency_notes: args.p_emergency_notes ?? null,
        communication_preferences: args.p_communication_preferences ?? [],
        accessibility_needs: args.p_accessibility_needs ?? [],
        mobility_needs: args.p_mobility_needs ?? [],
        orientation_notes: args.p_orientation_notes ?? null,
      });
    }

    return {
      data: {
        dependent_id: dependentId,
        relationship_id: targetRel.id,
        role: userRow.role,
        status: "ACTIVE",
      },
      error: null,
    };
  }

  return { db, seedAuthAccount, createSessionClient };
}

test("1. Un responsable PARENT puede dar de alta un menor/estudiante y queda vinculado sin crear cuenta Auth", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-1", "PARENT");
  const parentClient = env.createSessionClient("parent-1");

  const form = {
    ...createEmptyDependentForm("STUDENT", "Madre"),
    fullName: "Valentina López",
    preferredName: "Vale",
    birthDate: "2014-05-12",
    city: "Zapopan",
    bloodType: "O+",
    allergies: "Penicilina",
    educationLevel: "Primaria",
  };

  const result = await registerDependentForSession(parentClient, form, FIXED_TODAY);
  assert.equal(result.error, null);
  assert.ok(result.data?.dependentId);
  assert.equal(result.data.role, "STUDENT");
  assert.equal(result.data.status, "ACTIVE");

  // No se creó cuenta en auth.users para el dependiente
  assert.equal(env.db.authUsers.has(result.data.dependentId), false);
  assert.equal(env.db.users.get(result.data.dependentId)?.auth_user_id, null);
  assert.equal(env.db.users.get(result.data.dependentId)?.created_by_responsible_id, "parent-1");

  // Perfil de estudiante persistido y vinculado al responsable autenticado
  const studentRow = env.db.studentProfiles.get(result.data.dependentId);
  assert.equal(studentRow?.full_name, "Valentina López");
  assert.equal(studentRow?.parent_id, "parent-1");
  assert.equal(studentRow?.education_level, "Primaria");
});

test("2. Un responsable TUTOR está autorizado y puede dar de alta un menor/estudiante", async () => {
  assert.equal(isAuthorizedResponsibleRole("PARENT"), true);
  assert.equal(isAuthorizedResponsibleRole("TUTOR"), true);

  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("tutor-1", "TUTOR");
  const tutorClient = env.createSessionClient("tutor-1");

  const form = {
    ...createEmptyDependentForm("STUDENT", "Tutor legal"),
    fullName: "Mateo Hernández",
    birthDate: "2012-09-20",
    city: "Guadalajara",
    educationLevel: "Secundaria",
  };

  const result = await registerDependentForSession(tutorClient, form, FIXED_TODAY);
  assert.equal(result.error, null);
  assert.ok(result.data?.dependentId);
  assert.equal(result.data.role, "STUDENT");

  const loaded = await loadResponsibleDependents(tutorClient, "tutor-1", FIXED_TODAY);
  assert.equal(loaded.error, null);
  assert.equal(loaded.data?.length, 1);
  assert.equal(loaded.data[0].fullName, "Mateo Hernández");
  assert.equal(loaded.data[0].relationship, "Tutor legal");
  assert.equal(loaded.data[0].age, 14);
});

test("3. Un responsable autorizado puede dar de alta una persona ASSISTED con preferencias de apoyo", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-assisted", "PARENT");
  const client = env.createSessionClient("parent-assisted");

  const form = {
    ...createEmptyDependentForm("ASSISTED", "Hija responsable"),
    fullName: "Carmen Ruiz",
    preferredName: "Carmelita",
    birthDate: "1951-03-10",
    city: "Tlaquepaque",
    contactPhone: "33 1234 5678",
    bloodType: "A+",
    medications: "Losartán 50mg",
    supportNeeds: "Acompañamiento en cruces viales",
    communicationPreferences: ["spoken", "simple"],
    accessibilityNeeds: ["visual", "large-controls"],
    mobilityNeeds: ["cane", "accessible-routes"],
    orientationNotes: "Llamar a su hija si pierde referencia de ruta",
  };

  const result = await registerDependentForSession(client, form, FIXED_TODAY);
  assert.equal(result.error, null);
  assert.equal(result.data?.role, "ASSISTED");

  const assistedRow = env.db.assistedProfiles.get(result.data.dependentId);
  assert.equal(assistedRow?.full_name, "Carmen Ruiz");
  assert.deepEqual(assistedRow?.communication_preferences, ["spoken", "simple"]);
  assert.deepEqual(assistedRow?.accessibility_needs, ["visual", "large-controls"]);
  assert.deepEqual(assistedRow?.mobility_needs, ["cane", "accessible-routes"]);
  assert.equal(assistedRow?.orientation_notes, "Llamar a su hija si pierde referencia de ruta");
});

test("4. Los registros creados se consultan y reaparecen íntegros al recargar el dashboard", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-reload", "PARENT");

  const firstSessionClient = env.createSessionClient("parent-reload");
  await registerDependentForSession(
    firstSessionClient,
    {
      ...createEmptyDependentForm("STUDENT", "Padre"),
      fullName: "Sofía Ramírez",
      preferredName: "Sofi",
      birthDate: "2016-01-15",
      city: "Guadalajara",
    },
    FIXED_TODAY
  );
  await registerDependentForSession(
    firstSessionClient,
    {
      ...createEmptyDependentForm("ASSISTED", "Sobrino responsable"),
      fullName: "Jorge Ramírez",
      city: "Tonala",
      mobilityNeeds: ["wheelchair"],
    },
    FIXED_TODAY
  );

  // Simular recarga completa con nueva instancia de cliente
  const reloadedClient = env.createSessionClient("parent-reload");
  const reloaded = await loadResponsibleDependents(reloadedClient, "parent-reload", FIXED_TODAY);
  assert.equal(reloaded.error, null);
  assert.equal(reloaded.data?.length, 2);

  const byCategory = new Map(reloaded.data.map((d) => [d.category, d]));
  assert.equal(byCategory.get("STUDENT")?.displayName, "Sofi");
  assert.equal(byCategory.get("STUDENT")?.fullName, "Sofía Ramírez");
  assert.equal(byCategory.get("ASSISTED")?.displayName, "Jorge Ramírez");
  assert.deepEqual(byCategory.get("ASSISTED")?.mobilityNeeds, ["wheelchair"]);
});

test("5. Datos inválidos o fallos intermedios muestran errores comprensibles y no crean registros parciales", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-val", "PARENT");
  const client = env.createSessionClient("parent-val");

  // Falta nombre completo
  const missingName = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: " ", birthDate: "2015-04-10" },
    FIXED_TODAY
  );
  assert.match(missingName.error ?? "", /nombre completo/i);

  // Estudiante sin fecha de nacimiento
  const missingBirth = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Luis Gómez", birthDate: "" },
    FIXED_TODAY
  );
  assert.match(missingBirth.error ?? "", /fecha de nacimiento es obligatoria/i);

  // Estudiante mayor de edad (>= 18 años)
  const adultStudent = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Luis Gómez", birthDate: "2004-01-10" },
    FIXED_TODAY
  );
  assert.match(adultStudent.error ?? "", /menor de 18 años/i);

  // Fecha en el futuro para ASSISTED
  const futureDate = validateDependentInput(
    { ...createEmptyDependentForm("ASSISTED", "Tutor"), fullName: "Elena Paz", birthDate: "2028-01-01" },
    FIXED_TODAY
  );
  assert.equal(futureDate.valid, false);
  if (!futureDate.valid) {
    assert.match(futureDate.error, /futuro/i);
  }

  // Verificar que ninguna validación fallida creó filas
  assert.equal(env.db.guardianRelationships.size, 0);
  assert.equal(env.db.studentProfiles.size, 0);
  assert.equal(env.db.assistedProfiles.size, 0);
  assert.equal(env.db.users.size, 1); // únicamente parent-val

  // Simular fallo durante escritura de perfil para verificar rollback atómico (sin huérfanos)
  env.db.failNextProfileWrite = true;
  const txFailure = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Ana Torres", birthDate: "2015-06-01" },
    FIXED_TODAY
  );
  assert.notEqual(txFailure.error, null);
  assert.equal(env.db.guardianRelationships.size, 0);
  assert.equal(env.db.studentProfiles.size, 0);
  assert.equal(env.db.users.size, 1); // sin usuario ni relación huérfana
});

test("6. Usuarios sin rol autorizado o suspendidos no pueden crear dependientes", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-user", "STUDENT");
  env.seedAuthAccount("assisted-user", "ASSISTED");
  env.seedAuthAccount("no-role-user", null);
  env.seedAuthAccount("suspended-parent", "PARENT", { isSuspended: true });

  const validForm = {
    ...createEmptyDependentForm("ASSISTED", "Familiar"),
    fullName: "Persona Protegida",
  };

  for (const unauthorizedId of ["student-user", "assisted-user", "no-role-user", "suspended-parent", null]) {
    const client = env.createSessionClient(unauthorizedId);
    const res = await registerDependentForSession(client, validForm, FIXED_TODAY);
    assert.equal(res.data, null);
    assert.ok(res.error);
  }

  assert.equal(env.db.guardianRelationships.size, 0);
  assert.equal(env.db.assistedProfiles.size, 0);
});

test("7. Un responsable no puede consultar ni modificar dependientes de otra cuenta aunque manipule IDs", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-owner", "PARENT");
  env.seedAuthAccount("tutor-intruder", "TUTOR");

  const ownerClient = env.createSessionClient("parent-owner");
  const intruderClient = env.createSessionClient("tutor-intruder");

  const created = await registerDependentForSession(
    ownerClient,
    {
      ...createEmptyDependentForm("STUDENT", "Padre"),
      fullName: "Diego Morales",
      birthDate: "2015-08-19",
      allergies: "Nueces",
    },
    FIXED_TODAY
  );
  const victimDependentId = created.data.dependentId;

  // Intento de consulta manipulando el responsibleUserId pasado a loadResponsibleDependents
  const spoofedRead = await loadResponsibleDependents(intruderClient, "parent-owner", FIXED_TODAY);
  assert.equal(spoofedRead.error, null);
  assert.equal(spoofedRead.data?.length, 0);

  // Intento de consulta directa de student_profiles por ID ajeno
  const { data: directProfileRows } = await intruderClient
    .from("student_profiles")
    .select("user_id, full_name")
    .eq("user_id", victimDependentId);
  assert.equal(directProfileRows.length, 0);

  // Intento de modificación pasando el dependentId de otra cuenta
  const spoofedUpdate = await updateDependentForSession(
    intruderClient,
    victimDependentId,
    {
      ...createEmptyDependentForm("STUDENT", "Tutor intruso"),
      fullName: "Nombre Alterado",
      birthDate: "2015-08-19",
    },
    FIXED_TODAY
  );
  assert.equal(spoofedUpdate.data, null);
  assert.match(spoofedUpdate.error ?? "", /autorización/i);

  // Verificar que los datos originales siguen intactos y el propietario sí puede actualizarlos
  assert.equal(env.db.studentProfiles.get(victimDependentId)?.full_name, "Diego Morales");

  const legitimateUpdate = await updateDependentForSession(
    ownerClient,
    victimDependentId,
    {
      ...createEmptyDependentForm("STUDENT", "Padre"),
      fullName: "Diego Morales Actualizado",
      birthDate: "2015-08-19",
      allergies: "Nueces y polen",
    },
    FIXED_TODAY
  );
  assert.equal(legitimateUpdate.error, null);
  assert.equal(env.db.studentProfiles.get(victimDependentId)?.full_name, "Diego Morales Actualizado");
});

test("8. Los flujos de ubicación y consentimiento no se activan ni se alteran al crear el perfil, y la migración mantiene las garantías RLS", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-loc", "PARENT");
  const client = env.createSessionClient("parent-loc");

  const studentRes = await registerDependentForSession(
    client,
    {
      ...createEmptyDependentForm("STUDENT", "Madre"),
      fullName: "Camila Vega",
      birthDate: "2013-11-02",
    },
    FIXED_TODAY
  );
  const assistedRes = await registerDependentForSession(
    client,
    {
      ...createEmptyDependentForm("ASSISTED", "Madre"),
      fullName: "Roberto Vega",
    },
    FIXED_TODAY
  );

  assert.equal(studentRes.error, null);
  assert.equal(assistedRes.error, null);
  assert.equal(calculateAgeFromBirthDate("2013-11-02", FIXED_TODAY), 13);

  // Ningún registro de compartición de ubicación se crea ni se habilita al registrar dependientes
  assert.equal(env.db.locationShares.size, 0);
  const { data: visibleShares } = await client.from("location_shares").select("id");
  assert.equal(visibleShares.length, 0);

  // Verificar que la migración SQL define funciones, RLS y no debilita location_shares
  const migrationPath = path.resolve(
    __dirname,
    "../supabase/migrations/202611260001_dependent_onboarding.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /create or replace function public\.current_user_is_responsible\(\)/i);
  assert.match(sql, /create or replace function public\.create_dependent_profile\(/i);
  assert.match(sql, /create or replace function public\.update_dependent_profile\(/i);
  assert.match(sql, /PARENT'::public\.user_role,\s*'TUTOR'::public\.user_role/);
  assert.doesNotMatch(sql, /drop policy[^\n]*location_shares/i);
  assert.doesNotMatch(sql, /insert into public\.location_shares/i);
});
