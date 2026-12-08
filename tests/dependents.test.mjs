import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  calculateAgeFromBirthDate,
  confirmDependentForSession,
  createEmptyDependentForm,
  generateDependentLinkCodeForSession,
  isAuthorizedResponsibleRole,
  loadResponsibleDependents,
  redeemDependentLinkCodeForSession,
  registerDependentForSession,
  saveOwnDependentProfileForSession,
  updateDependentForSession,
  validateDependentInput,
} from "../src/lib/dependents.ts";
import {
  getProfileSaveConfirmationError,
  isProfileSaveConfirmed,
  PROFILE_SAVE_CONFIRM_WORD,
} from "../src/lib/profile-edit.ts";
import {
  getGuardianDestinationStatusLabel,
  getGuardianDestinationTransition,
  isGuardianDestinationExpired,
} from "../src/lib/guardian-destinations.ts";
import {
  countPendingSafetyAlerts,
  getSafetyAlertStatusLabel,
  getSafetyAlertTypeLabel,
  loadSafetyAlertsForSession,
  triggerSafetyAlertForSession,
  updateSafetyAlertStatusForSession,
  validateSafetyAlertInput,
} from "../src/lib/safety-alerts.ts";
import { POI_DATA } from "../src/data/poi.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXED_TODAY = new Date(2026, 10, 26); // 2026-11-26

function sha256Hex(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Simulador transaccional en memoria de las tablas, triggers, políticas RLS y funciones RPC
 * definidas en las migraciones de Supabase (incluyendo 202611260001 y 202611300001).
 */
function createMockSupabaseEnvironment() {
  const db = {
    authUsers: new Map(), // auth.users (credenciales de acceso)
    users: new Map(), // public.users
    guardianRelationships: new Map(), // public.guardian_relationships
    studentProfiles: new Map(), // public.student_profiles
    assistedProfiles: new Map(), // public.assisted_profiles
    locationShares: new Map(), // public.location_shares
    safetyAlerts: new Map(), // public.safety_alerts
    failNextProfileWrite: false,
    nowMs: Date.UTC(2026, 10, 30, 15, 0, 0),
  };

  function nowIso() {
    return new Date(db.nowMs).toISOString();
  }

  function seedAuthAccount(id, role, { isSuspended = false } = {}) {
    db.authUsers.set(id, { id, email: `${id}@example.com` });
    db.users.set(id, {
      id,
      auth_user_id: id,
      created_by_responsible_id: null,
      link_code_hash: null,
      link_code_expires_at: null,
      role,
      is_suspended: isSuspended,
      created_at: nowIso(),
      updated_at: nowIso(),
    });
    if (role === "STUDENT") {
      db.studentProfiles.set(id, {
        user_id: id,
        parent_id: null,
        full_name: null,
        preferred_name: null,
        birth_date: null,
        city: null,
        contact_phone: null,
        blood_type: null,
        allergies: null,
        medications: null,
        medical_conditions: null,
        support_needs: null,
        emergency_notes: null,
        education_level: null,
        profile_status: "INCOMPLETE",
        confirmed_at: null,
        confirmed_by: null,
      });
    } else if (role === "ASSISTED") {
      db.assistedProfiles.set(id, {
        user_id: id,
        full_name: null,
        preferred_name: null,
        birth_date: null,
        city: null,
        contact_phone: null,
        blood_type: null,
        allergies: null,
        medications: null,
        medical_conditions: null,
        support_needs: null,
        emergency_notes: null,
        communication_preferences: [],
        accessibility_needs: [],
        mobility_needs: [],
        orientation_notes: null,
        profile_status: "INCOMPLETE",
        confirmed_at: null,
        confirmed_by: null,
        created_at: nowIso(),
        updated_at: nowIso(),
      });
    }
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

    if (table === "safety_alerts") {
      return Array.from(db.safetyAlerts.values()).filter(
        (row) =>
          row.dependent_id === sessionUserId ||
          (isResponsibleUser(sessionUserId) &&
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
              async limit(maxCount) {
                const res = await execute();
                return { data: res.data.slice(0, maxCount), error: null };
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
          async upsert(values) {
            if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
              return { error: { code: "42501", message: "Not authenticated" } };
            }

            if (table === "student_profiles") {
              if (values.user_id !== sessionUserId) {
                return { error: { code: "42501", message: "RLS policy violation" } };
              }
              const existing = db.studentProfiles.get(sessionUserId) ?? { user_id: sessionUserId };
              // Trigger enforce_dependent_self_edit_pending: siempre fuerza PENDING cuando auth.uid() = user_id
              db.studentProfiles.set(sessionUserId, {
                ...existing,
                ...values,
                profile_status: String(values.full_name ?? "").trim() ? "PENDING" : "INCOMPLETE",
                confirmed_at: null,
                confirmed_by: null,
              });
              return { error: null };
            }

            if (table === "assisted_profiles") {
              if (values.user_id !== sessionUserId) {
                return { error: { code: "42501", message: "RLS policy violation" } };
              }
              const existing = db.assistedProfiles.get(sessionUserId) ?? { user_id: sessionUserId };
              db.assistedProfiles.set(sessionUserId, {
                ...existing,
                ...values,
                profile_status: String(values.full_name ?? "").trim() ? "PENDING" : "INCOMPLETE",
                confirmed_at: null,
                confirmed_by: null,
                updated_at: nowIso(),
              });
              return { error: null };
            }

            return { error: { code: "42501", message: `Unsupported upsert table ${table}` } };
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
        if (fn === "generate_dependent_link_code") {
          return runGenerateLinkCodeRpc(sessionUserId, args);
        }
        if (fn === "redeem_dependent_link_code") {
          return runRedeemLinkCodeRpc(sessionUserId, args);
        }
        if (fn === "confirm_dependent_profile") {
          return runConfirmDependentRpc(sessionUserId, args);
        }
        if (fn === "trigger_safety_alert") {
          return runTriggerSafetyAlertRpc(sessionUserId, args);
        }
        if (fn === "update_safety_alert_status") {
          return runUpdateSafetyAlertStatusRpc(sessionUserId, args);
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

  function runGenerateLinkCodeRpc(sessionUserId, args = {}) {
    if (typeof args.p_ttl_minutes !== "number") {
      return {
        data: null,
        error: {
          code: "PGRST202",
          details: "Expected named parameter p_ttl_minutes",
          message: "Could not find the function public.generate_dependent_link_code without parameters in the schema cache",
        },
      };
    }
    if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "Debes iniciar sesión para generar un código de vinculación." } };
    }
    const userRow = db.users.get(sessionUserId);
    if (
      !userRow ||
      userRow.is_suspended === true ||
      !userRow.auth_user_id ||
      (userRow.role !== "STUDENT" && userRow.role !== "ASSISTED")
    ) {
      return { data: null, error: { code: "42501", message: "Solo una cuenta activa de menor o persona asistida puede generar códigos de vinculación." } };
    }

    for (const rel of db.guardianRelationships.values()) {
      if (rel.dependent_id === sessionUserId && rel.status === "ACTIVE") {
        return { data: null, error: { code: "22023", message: "Tu perfil ya cuenta con una persona responsable vinculada." } };
      }
    }

    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let cleanCode = "";
    for (let i = 0; i < 8; i += 1) {
      cleanCode += alphabet[Math.floor(Math.random() * alphabet.length)];
    }

    const expiresAt = new Date(db.nowMs + 20 * 60 * 1000).toISOString();
    db.users.set(sessionUserId, {
      ...userRow,
      link_code_hash: sha256Hex(cleanCode),
      link_code_expires_at: expiresAt,
      updated_at: nowIso(),
    });

    return {
      data: {
        code: `${cleanCode.slice(0, 4)}-${cleanCode.slice(4, 8)}`,
        expires_at: expiresAt,
      },
      error: null,
    };
  }

  function runRedeemLinkCodeRpc(sessionUserId, args) {
    if (!sessionUserId || !isResponsibleUser(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "Solo una cuenta responsable (padre, madre o tutor) puede vincular perfiles dependientes." } };
    }

    const cleanCode = String(args.p_link_code ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const relationship = String(args.p_relationship ?? "").trim();
    if (cleanCode.length !== 8 || !relationship) {
      return { data: null, error: { code: "22023", message: "Datos de vinculación inválidos." } };
    }

    const targetHash = sha256Hex(cleanCode);
    let dependentUser = null;
    for (const u of db.users.values()) {
      if (
        u.link_code_hash === targetHash &&
        u.auth_user_id !== null &&
        (u.role === "STUDENT" || u.role === "ASSISTED") &&
        u.is_suspended !== true &&
        u.id !== sessionUserId
      ) {
        dependentUser = u;
        break;
      }
    }

    if (
      !dependentUser ||
      !dependentUser.link_code_expires_at ||
      new Date(dependentUser.link_code_expires_at).getTime() <= db.nowMs
    ) {
      return { data: null, error: { code: "22023", message: "El código de vinculación no es válido, ya fue utilizado o expiró." } };
    }

    for (const rel of db.guardianRelationships.values()) {
      if (rel.dependent_id === dependentUser.id && rel.responsible_id !== sessionUserId && rel.status === "ACTIVE") {
        return { data: null, error: { code: "22023", message: "Este perfil ya cuenta con una persona responsable activa vinculada." } };
      }
    }

    // Invalidar código de inmediato (un solo uso)
    db.users.set(dependentUser.id, {
      ...dependentUser,
      link_code_hash: null,
      link_code_expires_at: null,
      updated_at: nowIso(),
    });

    const relationshipId = crypto.randomUUID();
    db.guardianRelationships.set(relationshipId, {
      id: relationshipId,
      responsible_id: sessionUserId,
      dependent_id: dependentUser.id,
      relationship,
      status: "ACTIVE",
      created_by: sessionUserId,
      created_at: nowIso(),
      updated_at: nowIso(),
    });

    // Dejar el perfil en estado PENDING para obligar revisión/confirmación del responsable
    if (dependentUser.role === "STUDENT") {
      const existing = db.studentProfiles.get(dependentUser.id) ?? { user_id: dependentUser.id };
      db.studentProfiles.set(dependentUser.id, {
        ...existing,
        parent_id: existing.parent_id ?? sessionUserId,
        profile_status: "PENDING",
        confirmed_at: null,
        confirmed_by: null,
      });
    } else {
      const existing = db.assistedProfiles.get(dependentUser.id) ?? { user_id: dependentUser.id };
      db.assistedProfiles.set(dependentUser.id, {
        ...existing,
        profile_status: "PENDING",
        confirmed_at: null,
        confirmed_by: null,
        updated_at: nowIso(),
      });
    }

    return {
      data: {
        dependent_id: dependentUser.id,
        relationship_id: relationshipId,
        role: dependentUser.role,
        status: "ACTIVE",
        profile_status: "PENDING",
      },
      error: null,
    };
  }

  function runConfirmDependentRpc(sessionUserId, args) {
    if (!sessionUserId || !isResponsibleUser(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "No tienes permisos para confirmar perfiles dependientes." } };
    }

    const dependentId = args.p_dependent_id;
    let targetRel = null;
    for (const rel of db.guardianRelationships.values()) {
      if (rel.responsible_id === sessionUserId && rel.dependent_id === dependentId && rel.status === "ACTIVE") {
        targetRel = rel;
        break;
      }
    }

    if (!targetRel) {
      return { data: null, error: { code: "42501", message: "No tienes autorización sobre este perfil dependiente." } };
    }

    const dependentUser = db.users.get(dependentId);
    const confirmedAt = nowIso();

    if (dependentUser.role === "STUDENT") {
      const profile = db.studentProfiles.get(dependentId);
      if (!profile || String(profile.full_name ?? "").trim().length < 2) {
        return { data: null, error: { code: "22023", message: "Completa el nombre completo del menor antes de confirmar el perfil." } };
      }
      const age = calculateAgeFromBirthDate(profile.birth_date, FIXED_TODAY);
      if (age === null || age >= 18) {
        return { data: null, error: { code: "22023", message: "Revisa y completa una fecha de nacimiento válida (menor de 18 años) antes de confirmar." } };
      }
      db.studentProfiles.set(dependentId, {
        ...profile,
        profile_status: "ACTIVE",
        confirmed_at: confirmedAt,
        confirmed_by: sessionUserId,
      });
    } else {
      const profile = db.assistedProfiles.get(dependentId);
      if (!profile || String(profile.full_name ?? "").trim().length < 2) {
        return { data: null, error: { code: "22023", message: "Completa el nombre completo de la persona asistida antes de confirmar el perfil." } };
      }
      db.assistedProfiles.set(dependentId, {
        ...profile,
        profile_status: "ACTIVE",
        confirmed_at: confirmedAt,
        confirmed_by: sessionUserId,
        updated_at: confirmedAt,
      });
    }

    return {
      data: {
        dependent_id: dependentId,
        relationship_id: targetRel.id,
        role: dependentUser.role,
        status: "ACTIVE",
        profile_status: "ACTIVE",
        confirmed_at: confirmedAt,
      },
      error: null,
    };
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
      const now = nowIso();

      db.users.set(dependentId, {
        id: dependentId,
        auth_user_id: null,
        created_by_responsible_id: sessionUserId,
        link_code_hash: null,
        link_code_expires_at: null,
        role,
        is_suspended: false,
        created_at: now,
        updated_at: now,
      });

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
          confirmed_at: now,
          confirmed_by: sessionUserId,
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
          confirmed_at: now,
          confirmed_by: sessionUserId,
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
          profile_status: "ACTIVE",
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
    const now = nowIso();
    targetRel.relationship = args.p_relationship;
    targetRel.updated_at = now;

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
        profile_status: "ACTIVE",
        confirmed_at: now,
        confirmed_by: sessionUserId,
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
        profile_status: "ACTIVE",
        confirmed_at: now,
        confirmed_by: sessionUserId,
        updated_at: now,
      });
    }

    return {
      data: {
        dependent_id: dependentId,
        relationship_id: targetRel.id,
        role: userRow.role,
        status: "ACTIVE",
        profile_status: "ACTIVE",
      },
      error: null,
    };
  }

  function advanceMinutes(minutes) {
    db.nowMs += minutes * 60 * 1000;
  }

  function runTriggerSafetyAlertRpc(sessionUserId, args = {}) {
    if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "Debes iniciar sesión para enviar una alerta de ayuda." } };
    }
    const userRow = db.users.get(sessionUserId);
    if (
      !userRow ||
      userRow.is_suspended === true ||
      !userRow.auth_user_id ||
      (userRow.role !== "STUDENT" && userRow.role !== "ASSISTED")
    ) {
      return { data: null, error: { code: "42501", message: "Solo una cuenta activa de menor o persona asistida puede emitir alertas SOS." } };
    }

    let hasActiveGuardian = false;
    for (const rel of db.guardianRelationships.values()) {
      if (rel.dependent_id === sessionUserId && rel.status === "ACTIVE") {
        hasActiveGuardian = true;
        break;
      }
    }
    if (!hasActiveGuardian) {
      return {
        data: null,
        error: {
          code: "22023",
          message: "Necesitas tener una persona responsable vinculada activamente para enviar una alerta SOS.",
        },
      };
    }

    const alertType = String(args.p_alert_type ?? "SOS").trim().toUpperCase();
    if (alertType !== "SOS" && alertType !== "HELP_REQUEST") {
      return { data: null, error: { code: "22023", message: "El tipo de alerta solicitado no es válido." } };
    }

    const rawMsg = typeof args.p_message === "string" ? args.p_message.trim() : "";
    const cleanMessage = rawMsg.length > 0 ? rawMsg : null;
    if (cleanMessage && cleanMessage.length > 300) {
      return { data: null, error: { code: "22023", message: "El mensaje opcional de la alerta no puede exceder 300 caracteres." } };
    }

    const lat = args.p_latitude ?? null;
    const lng = args.p_longitude ?? null;
    if ((lat === null) !== (lng === null)) {
      return { data: null, error: { code: "22023", message: "Las coordenadas de ubicación adjuntas están incompletas." } };
    }
    if (lat !== null && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) {
      return { data: null, error: { code: "22023", message: "Las coordenadas de ubicación adjuntas están fuera de rango." } };
    }

    const acc = lat === null ? null : args.p_accuracy ?? null;
    const now = nowIso();

    // Deduplicación de 30 segundos
    for (const existing of db.safetyAlerts.values()) {
      if (
        existing.dependent_id === sessionUserId &&
        existing.status === "ACTIVE" &&
        db.nowMs - Date.parse(existing.created_at) <= 30_000
      ) {
        existing.message = cleanMessage ?? existing.message;
        existing.latitude = lat ?? existing.latitude;
        existing.longitude = lng ?? existing.longitude;
        existing.accuracy = acc ?? existing.accuracy;
        existing.updated_at = now;
        return {
          data: {
            alert_id: existing.id,
            dependent_id: sessionUserId,
            alert_type: alertType,
            status: "ACTIVE",
            created_at: existing.created_at,
            deduplicated: true,
          },
          error: null,
        };
      }
    }

    const id = crypto.randomUUID();
    db.safetyAlerts.set(id, {
      id,
      dependent_id: sessionUserId,
      alert_type: alertType,
      status: "ACTIVE",
      message: cleanMessage,
      latitude: lat,
      longitude: lng,
      accuracy: acc,
      acknowledged_by: null,
      acknowledged_at: null,
      resolved_by: null,
      resolved_at: null,
      created_at: now,
      updated_at: now,
    });

    return {
      data: {
        alert_id: id,
        dependent_id: sessionUserId,
        alert_type: alertType,
        status: "ACTIVE",
        created_at: now,
        deduplicated: false,
      },
      error: null,
    };
  }

  function runUpdateSafetyAlertStatusRpc(sessionUserId, args = {}) {
    if (!sessionUserId || !db.authUsers.has(sessionUserId)) {
      return { data: null, error: { code: "42501", message: "Debes iniciar sesión para actualizar una alerta." } };
    }
    const userRow = db.users.get(sessionUserId);
    if (!userRow || userRow.is_suspended === true) {
      return { data: null, error: { code: "42501", message: "Tu cuenta no tiene permisos activos para actualizar alertas." } };
    }

    const alertId = args.p_alert_id;
    const nextStatus = String(args.p_next_status ?? "").trim().toUpperCase();
    if (!alertId || (nextStatus !== "ACKNOWLEDGED" && nextStatus !== "RESOLVED")) {
      return { data: null, error: { code: "22023", message: "El estado de alerta solicitado no es válido." } };
    }

    const alertRow = db.safetyAlerts.get(alertId);
    if (!alertRow) {
      return { data: null, error: { code: "42501", message: "No tienes autorización para actualizar esta alerta." } };
    }

    const isOwnerDependent = alertRow.dependent_id === sessionUserId;
    const isLinkedResponsible =
      isResponsibleUser(sessionUserId) &&
      hasActiveRelationship(sessionUserId, alertRow.dependent_id);

    if (!isOwnerDependent && !isLinkedResponsible) {
      return { data: null, error: { code: "42501", message: "No tienes autorización para actualizar esta alerta." } };
    }
    if (isOwnerDependent && !isLinkedResponsible && nextStatus !== "RESOLVED") {
      return { data: null, error: { code: "42501", message: "Solo tu persona responsable puede marcar la alerta como en atención." } };
    }
    if (alertRow.status === "RESOLVED") {
      return { data: null, error: { code: "22023", message: "Esta alerta ya fue marcada como resuelta." } };
    }

    const now = nowIso();
    if (nextStatus === "ACKNOWLEDGED") {
      alertRow.status = "ACKNOWLEDGED";
      alertRow.acknowledged_by = alertRow.acknowledged_by ?? sessionUserId;
      alertRow.acknowledged_at = alertRow.acknowledged_at ?? now;
      alertRow.updated_at = now;
    } else {
      alertRow.status = "RESOLVED";
      if (!alertRow.acknowledged_by && isLinkedResponsible) {
        alertRow.acknowledged_by = sessionUserId;
        alertRow.acknowledged_at = now;
      }
      alertRow.resolved_by = sessionUserId;
      alertRow.resolved_at = now;
      alertRow.updated_at = now;
    }

    return {
      data: {
        alert_id: alertRow.id,
        dependent_id: alertRow.dependent_id,
        status: alertRow.status,
        acknowledged_by: alertRow.acknowledged_by,
        acknowledged_at: alertRow.acknowledged_at,
        resolved_by: alertRow.resolved_by,
        resolved_at: alertRow.resolved_at,
        updated_at: now,
      },
      error: null,
    };
  }

  return { db, seedAuthAccount, createSessionClient, advanceMinutes };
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

  assert.equal(env.db.authUsers.has(result.data.dependentId), false);
  assert.equal(env.db.users.get(result.data.dependentId)?.auth_user_id, null);
  assert.equal(env.db.users.get(result.data.dependentId)?.created_by_responsible_id, "parent-1");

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

  const missingName = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: " ", birthDate: "2015-04-10" },
    FIXED_TODAY
  );
  assert.match(missingName.error ?? "", /nombre completo/i);

  const missingBirth = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Luis Gómez", birthDate: "" },
    FIXED_TODAY
  );
  assert.match(missingBirth.error ?? "", /fecha de nacimiento es obligatoria/i);

  const adultStudent = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Luis Gómez", birthDate: "2004-01-10" },
    FIXED_TODAY
  );
  assert.match(adultStudent.error ?? "", /menor de 18 años/i);

  const futureDate = validateDependentInput(
    { ...createEmptyDependentForm("ASSISTED", "Tutor"), fullName: "Elena Paz", birthDate: "2028-01-01" },
    FIXED_TODAY
  );
  assert.equal(futureDate.valid, false);
  if (!futureDate.valid) {
    assert.match(futureDate.error, /futuro/i);
  }

  assert.equal(env.db.guardianRelationships.size, 0);
  assert.equal(env.db.studentProfiles.size, 0);
  assert.equal(env.db.assistedProfiles.size, 0);
  assert.equal(env.db.users.size, 1);

  env.db.failNextProfileWrite = true;
  const txFailure = await registerDependentForSession(
    client,
    { ...createEmptyDependentForm("STUDENT", "Madre"), fullName: "Ana Torres", birthDate: "2015-06-01" },
    FIXED_TODAY
  );
  assert.notEqual(txFailure.error, null);
  assert.equal(env.db.guardianRelationships.size, 0);
  assert.equal(env.db.studentProfiles.size, 0);
  assert.equal(env.db.users.size, 1);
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

  const spoofedRead = await loadResponsibleDependents(intruderClient, "parent-owner", FIXED_TODAY);
  assert.equal(spoofedRead.error, null);
  assert.equal(spoofedRead.data?.length, 0);

  const { data: directProfileRows } = await intruderClient
    .from("student_profiles")
    .select("user_id, full_name")
    .eq("user_id", victimDependentId);
  assert.equal(directProfileRows.length, 0);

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

test("8. Los flujos de ubicación y consentimiento no se activan ni se alteran al crear el perfil", async () => {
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

  assert.equal(env.db.locationShares.size, 0);
  const { data: visibleShares } = await client.from("location_shares").select("id");
  assert.equal(visibleShares.length, 0);
});

test("9. Autocaptura: STUDENT y ASSISTED guardan sus datos habilitados y quedan en estado PENDING de confirmación", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-self", "STUDENT");
  env.seedAuthAccount("assisted-self", "ASSISTED");

  const studentClient = env.createSessionClient("student-self");
  const assistedClient = env.createSessionClient("assisted-self");

  const studentSave = await saveOwnDependentProfileForSession(
    studentClient,
    {
      category: "STUDENT",
      fullName: "Emiliano Ríos",
      preferredName: "Emi",
      birthDate: "2013-04-22",
      city: "Guadalajara",
      contactPhone: "",
      bloodType: "B+",
      allergies: "Polen",
      medications: "",
      medicalConditions: "Asma leve",
      supportNeeds: "",
      emergencyNotes: "Usa inhalador de rescate",
    },
    FIXED_TODAY
  );
  assert.equal(studentSave.error, null);
  assert.equal(studentSave.data?.profileStatus, "PENDING");
  assert.equal(env.db.studentProfiles.get("student-self")?.profile_status, "PENDING");
  assert.equal(env.db.studentProfiles.get("student-self")?.confirmed_at, null);

  const assistedSave = await saveOwnDependentProfileForSession(
    assistedClient,
    {
      category: "ASSISTED",
      fullName: "Martha Solís",
      preferredName: "Doña Martha",
      birthDate: "1949-07-14",
      city: "Zapopan",
      contactPhone: "33 9876 5432",
      bloodType: "O-",
      allergies: "Sulfa",
      medications: "Metformina",
      medicalConditions: "Diabetes tipo 2",
      supportNeeds: "Apoyo visual y rutas sin escalones",
      emergencyNotes: "",
      communicationPreferences: ["spoken", "time"],
      accessibilityNeeds: ["visual"],
      mobilityNeeds: ["cane", "stairs"],
      orientationNotes: "Conoce bien la zona de Chapalita",
    },
    FIXED_TODAY
  );
  assert.equal(assistedSave.error, null);
  assert.equal(assistedSave.data?.profileStatus, "PENDING");
  assert.equal(env.db.assistedProfiles.get("assisted-self")?.profile_status, "PENDING");
  assert.equal(env.db.assistedProfiles.get("assisted-self")?.confirmed_at, null);
});

test("10. Vinculación por código: asocia cuenta con PARENT o TUTOR y rechaza códigos inválidos, vencidos, reusados o roles no autorizados", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-code", "STUDENT");
  env.seedAuthAccount("assisted-code", "ASSISTED");
  env.seedAuthAccount("parent-link", "PARENT");
  env.seedAuthAccount("tutor-link", "TUTOR");
  env.seedAuthAccount("other-student", "STUDENT");

  const studentClient = env.createSessionClient("student-code");
  const assistedClient = env.createSessionClient("assisted-code");
  const parentClient = env.createSessionClient("parent-link");
  const tutorClient = env.createSessionClient("tutor-link");
  const unauthorizedClient = env.createSessionClient("other-student");

  // Un responsable no puede generar códigos de dependiente
  const forbiddenGen = await generateDependentLinkCodeForSession(parentClient);
  assert.equal(forbiddenGen.data, null);
  assert.ok(forbiddenGen.error);

  // Código que expira tras >20 minutos es rechazado
  const expiringCodeRes = await generateDependentLinkCodeForSession(studentClient);
  assert.equal(expiringCodeRes.error, null);
  env.advanceMinutes(25);
  const expiredRedeem = await redeemDependentLinkCodeForSession(parentClient, expiringCodeRes.data.code, "Madre");
  assert.equal(expiredRedeem.data, null);
  assert.match(expiredRedeem.error ?? "", /expiró|no es válido/i);

  // Generar nuevo código vigente para STUDENT
  const validStudentCode = await generateDependentLinkCodeForSession(studentClient);
  assert.equal(validStudentCode.error, null);

  // Rol no autorizado no puede canjear el código
  const unauthorizedRedeem = await redeemDependentLinkCodeForSession(unauthorizedClient, validStudentCode.data.code, "Hermano");
  assert.equal(unauthorizedRedeem.data, null);
  assert.ok(unauthorizedRedeem.error);

  // Código inexistente es rechazado
  const wrongCodeRedeem = await redeemDependentLinkCodeForSession(parentClient, "ZZZZ-9999", "Madre");
  assert.equal(wrongCodeRedeem.data, null);
  assert.match(wrongCodeRedeem.error ?? "", /no es válido/i);

  // PARENT canjea código válido exitosamente
  const okParentLink = await redeemDependentLinkCodeForSession(parentClient, validStudentCode.data.code, "Madre");
  assert.equal(okParentLink.error, null);
  assert.equal(okParentLink.data?.dependentId, "student-code");
  assert.equal(okParentLink.data?.profileStatus, "PENDING");

  // Reutilización del mismo código ya usado es rechazada (uso único)
  const reusedRedeem = await redeemDependentLinkCodeForSession(tutorClient, validStudentCode.data.code, "Tutor");
  assert.equal(reusedRedeem.data, null);
  assert.match(reusedRedeem.error ?? "", /utilizado|no es válido/i);

  // TUTOR también puede vincular a una cuenta ASSISTED con código válido
  const validAssistedCode = await generateDependentLinkCodeForSession(assistedClient);
  const okTutorLink = await redeemDependentLinkCodeForSession(tutorClient, validAssistedCode.data.code, "Tutor legal");
  assert.equal(okTutorLink.error, null);
  assert.equal(okTutorLink.data?.dependentId, "assisted-code");
  assert.equal(okTutorLink.data?.role, "ASSISTED");
  assert.equal(okTutorLink.data?.profileStatus, "PENDING");
});

test("11. Revisión y confirmación sin cambios: el responsable ve los datos previos del dependiente y los confirma (ACTIVE)", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-prev", "STUDENT");
  env.seedAuthAccount("parent-rev", "PARENT");

  const studentClient = env.createSessionClient("student-prev");
  const parentClient = env.createSessionClient("parent-rev");

  await saveOwnDependentProfileForSession(
    studentClient,
    {
      category: "STUDENT",
      fullName: "Renata Navarro",
      preferredName: "Rena",
      birthDate: "2015-02-18",
      city: "Zapopan",
      contactPhone: "",
      bloodType: "A+",
      allergies: "Ibuprofeno",
      medications: "",
      medicalConditions: "",
      supportNeeds: "",
      emergencyNotes: "Avisar de inmediato a su mamá",
    },
    FIXED_TODAY
  );

  const codeRes = await generateDependentLinkCodeForSession(studentClient);
  await redeemDependentLinkCodeForSession(parentClient, codeRes.data.code, "Madre");

  // Al cargar el dashboard del responsable, aparece con requiresConfirmation = true y todos los datos previos
  const beforeConfirm = await loadResponsibleDependents(parentClient, "parent-rev", FIXED_TODAY);
  assert.equal(beforeConfirm.data?.length, 1);
  assert.equal(beforeConfirm.data[0].fullName, "Renata Navarro");
  assert.equal(beforeConfirm.data[0].allergies, "Ibuprofeno");
  assert.equal(beforeConfirm.data[0].profileStatus, "PENDING");
  assert.equal(beforeConfirm.data[0].requiresConfirmation, true);

  // Confirmar tal cual sin cambios
  const confirmRes = await confirmDependentForSession(parentClient, "student-prev");
  assert.equal(confirmRes.error, null);
  assert.equal(confirmRes.data?.profileStatus, "ACTIVE");

  const afterConfirm = await loadResponsibleDependents(parentClient, "parent-rev", FIXED_TODAY);
  assert.equal(afterConfirm.data[0].profileStatus, "ACTIVE");
  assert.equal(afterConfirm.data[0].requiresConfirmation, false);
  assert.equal(afterConfirm.data[0].fullName, "Renata Navarro");
  assert.equal(afterConfirm.data[0].allergies, "Ibuprofeno");
  assert.ok(afterConfirm.data[0].confirmedAt);
});

test("12. Edición al confirmar y edición continua posterior por el responsable", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("assisted-edit", "ASSISTED");
  env.seedAuthAccount("tutor-edit", "TUTOR");

  const assistedClient = env.createSessionClient("assisted-edit");
  const tutorClient = env.createSessionClient("tutor-edit");

  await saveOwnDependentProfileForSession(
    assistedClient,
    {
      category: "ASSISTED",
      fullName: "Arturo Méndez",
      preferredName: "",
      birthDate: "1955-10-05",
      city: "Guadalajara",
      contactPhone: "",
      bloodType: "",
      allergies: "Ninguna",
      medications: "Aspirina",
      medicalConditions: "",
      supportNeeds: "",
      emergencyNotes: "",
      communicationPreferences: ["written"],
      accessibilityNeeds: [],
      mobilityNeeds: ["cane"],
      orientationNotes: "",
    },
    FIXED_TODAY
  );

  const codeRes = await generateDependentLinkCodeForSession(assistedClient);
  await redeemDependentLinkCodeForSession(tutorClient, codeRes.data.code, "Tutor legal");

  // 1) Corregir datos en el mismo momento de confirmar -> pasa a ACTIVE
  const confirmWithEdits = await updateDependentForSession(
    tutorClient,
    "assisted-edit",
    {
      ...createEmptyDependentForm("ASSISTED", "Tutor legal"),
      fullName: "Arturo Méndez Salazar",
      birthDate: "1955-10-05",
      city: "Guadalajara",
      bloodType: "O+",
      allergies: "Penicilina (corregido por tutor)",
      medications: "Ácido acetilsalicílico 100mg",
      communicationPreferences: ["written", "simple"],
      mobilityNeeds: ["cane", "accessible-routes"],
    },
    FIXED_TODAY
  );
  assert.equal(confirmWithEdits.error, null);
  assert.equal(confirmWithEdits.data?.profileStatus, "ACTIVE");

  let loaded = await loadResponsibleDependents(tutorClient, "tutor-edit", FIXED_TODAY);
  assert.equal(loaded.data[0].requiresConfirmation, false);
  assert.equal(loaded.data[0].fullName, "Arturo Méndez Salazar");
  assert.equal(loaded.data[0].bloodType, "O+");

  // 2) Editar nuevamente tiempo después de haber confirmado -> sigue ACTIVE con los nuevos datos
  env.advanceMinutes(120);
  const laterEdit = await updateDependentForSession(
    tutorClient,
    "assisted-edit",
    {
      ...createEmptyDependentForm("ASSISTED", "Tutor legal"),
      fullName: "Arturo Méndez Salazar",
      birthDate: "1955-10-05",
      city: "Tlaquepaque",
      bloodType: "O+",
      allergies: "Penicilina",
      medications: "Ácido acetilsalicílico 100mg y Enalapril",
      communicationPreferences: ["written", "simple"],
      mobilityNeeds: ["wheelchair", "accessible-routes"],
    },
    FIXED_TODAY
  );
  assert.equal(laterEdit.error, null);
  assert.equal(laterEdit.data?.profileStatus, "ACTIVE");

  loaded = await loadResponsibleDependents(tutorClient, "tutor-edit", FIXED_TODAY);
  assert.equal(loaded.data[0].city, "Tlaquepaque");
  assert.deepEqual(loaded.data[0].mobilityNeeds, ["wheelchair", "accessible-routes"]);
  assert.equal(loaded.data[0].requiresConfirmation, false);
});

test("13. Re-edición del dependiente tras estar confirmado vuelve a requerir confirmación sin romper el vínculo ni activar ubicación", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-reedit", "STUDENT");
  env.seedAuthAccount("parent-reedit", "PARENT");

  const studentClient = env.createSessionClient("student-reedit");
  const parentClient = env.createSessionClient("parent-reedit");

  await saveOwnDependentProfileForSession(
    studentClient,
    {
      category: "STUDENT",
      fullName: "Lucía Ortega",
      preferredName: "Lu",
      birthDate: "2012-03-08",
      city: "Guadalajara",
      contactPhone: "",
      bloodType: "O+",
      allergies: "",
      medications: "",
      medicalConditions: "",
      supportNeeds: "",
      emergencyNotes: "",
    },
    FIXED_TODAY
  );

  const codeRes = await generateDependentLinkCodeForSession(studentClient);
  await redeemDependentLinkCodeForSession(parentClient, codeRes.data.code, "Padre");
  await confirmDependentForSession(parentClient, "student-reedit");

  // Ahora la menor modifica sus datos desde su cuenta
  const selfUpdate = await saveOwnDependentProfileForSession(
    studentClient,
    {
      category: "STUDENT",
      fullName: "Lucía Ortega",
      preferredName: "Lu",
      birthDate: "2012-03-08",
      city: "Guadalajara",
      contactPhone: "33 5555 1212",
      bloodType: "O+",
      allergies: "Mariscos",
      medications: "",
      medicalConditions: "",
      supportNeeds: "",
      emergencyNotes: "",
    },
    FIXED_TODAY
  );
  assert.equal(selfUpdate.error, null);
  assert.equal(selfUpdate.data?.profileStatus, "PENDING");

  const parentView = await loadResponsibleDependents(parentClient, "parent-reedit", FIXED_TODAY);
  assert.equal(parentView.data?.length, 1);
  assert.equal(parentView.data[0].status, "ACTIVE"); // El vínculo sigue ACTIVE
  assert.equal(parentView.data[0].profileStatus, "PENDING"); // Pero requiere reconfirmación
  assert.equal(parentView.data[0].requiresConfirmation, true);
  assert.equal(parentView.data[0].allergies, "Mariscos");
  assert.equal(env.db.locationShares.size, 0); // Sin activar location_shares
});

test("14. Aislamiento entre cuentas al confirmar/leer/editar y verificación de migración mínima sin tablas nuevas", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("student-iso", "STUDENT");
  env.seedAuthAccount("parent-legit", "PARENT");
  env.seedAuthAccount("parent-other", "PARENT");

  const studentClient = env.createSessionClient("student-iso");
  const legitParent = env.createSessionClient("parent-legit");
  const otherParent = env.createSessionClient("parent-other");

  await saveOwnDependentProfileForSession(
    studentClient,
    {
      category: "STUDENT",
      fullName: "Sebastián Cruz",
      preferredName: "",
      birthDate: "2014-07-07",
      city: "Zapopan",
      contactPhone: "",
      bloodType: "",
      allergies: "",
      medications: "",
      medicalConditions: "",
      supportNeeds: "",
      emergencyNotes: "",
    },
    FIXED_TODAY
  );

  const codeRes = await generateDependentLinkCodeForSession(studentClient);
  await redeemDependentLinkCodeForSession(legitParent, codeRes.data.code, "Padre");

  // Otro responsable no puede leer, confirmar ni editar ese perfil
  const otherList = await loadResponsibleDependents(otherParent, "parent-legit", FIXED_TODAY);
  assert.equal(otherList.data?.length, 0);

  const illegalConfirm = await confirmDependentForSession(otherParent, "student-iso");
  assert.equal(illegalConfirm.data, null);
  assert.match(illegalConfirm.error ?? "", /autorización/i);

  const illegalEdit = await updateDependentForSession(
    otherParent,
    "student-iso",
    {
      ...createEmptyDependentForm("STUDENT", "Padre falso"),
      fullName: "Nombre Inválido",
      birthDate: "2014-07-07",
    },
    FIXED_TODAY
  );
  assert.equal(illegalEdit.data, null);
  assert.match(illegalEdit.error ?? "", /autorización/i);

  // Sigue pendiente para su padre legítimo y con su nombre original
  assert.equal(env.db.studentProfiles.get("student-iso")?.profile_status, "PENDING");
  assert.equal(env.db.studentProfiles.get("student-iso")?.full_name, "Sebastián Cruz");

  // Verificar que la nueva migración SQL no crea tablas nuevas ni toca location_shares
  const linkingMigrationPath = path.resolve(
    __dirname,
    "../supabase/migrations/202611300001_dependent_linking_confirmation.sql"
  );
  const linkingSql = fs.readFileSync(linkingMigrationPath, "utf8");
  assert.doesNotMatch(linkingSql, /create\s+table/i);
  assert.doesNotMatch(linkingSql, /location_shares\s*\(/i);
  assert.doesNotMatch(linkingSql, /insert\s+into\s+public\.location_shares/i);
  assert.match(linkingSql, /generate_dependent_link_code/i);
  assert.match(linkingSql, /redeem_dependent_link_code/i);
  assert.match(linkingSql, /confirm_dependent_profile/i);
});

test("15. Compatibilidad PostgREST (PGRST202): usa parámetro nombrado p_ttl_minutes, expone details/hint y valida migración 202612010001", async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://yqlxalhtqwtwvtqehekg.supabase.co";

  let receivedRpcArgs = null;
  const mockMissingRpcClient = {
    auth: {
      async getUser() {
        return { data: { user: { id: "student-rpc" } }, error: null };
      },
    },
    from() {
      throw new Error("Should not query tables directly");
    },
    async rpc(fn, args) {
      receivedRpcArgs = { fn, args };
      return {
        data: null,
        error: {
          code: "PGRST202",
          message: "Could not find the function public.generate_dependent_link_code(p_ttl_minutes) in the schema cache",
          details: "Searched for the function public.generate_dependent_link_code with parameter p_ttl_minutes",
          hint: "Perhaps you meant to call another function",
        },
      };
    },
  };

  const res = await generateDependentLinkCodeForSession(mockMissingRpcClient, 20);
  assert.deepEqual(receivedRpcArgs, {
    fn: "generate_dependent_link_code",
    args: { p_ttl_minutes: 20 },
  });
  assert.equal(res.data, null);
  assert.match(res.error ?? "", /yqlxalhtqwtwvtqehekg\.supabase\.co/);
  assert.match(res.error ?? "", /PGRST202/);
  assert.match(res.error ?? "", /Searched for the function/);

  const fixMigrationPath = path.resolve(
    __dirname,
    "../supabase/migrations/202612010001_fix_link_code_rpc_postgrest.sql"
  );
  const fixSql = fs.readFileSync(fixMigrationPath, "utf8");
  assert.match(fixSql, /drop function if exists public\.generate_dependent_link_code\(\)/i);
  assert.match(fixSql, /create or replace function public\.generate_dependent_link_code\(\s*p_ttl_minutes integer default 20\s*\)/i);
  assert.match(fixSql, /grant execute on function public\.generate_dependent_link_code\(integer\) to authenticated, service_role/i);
  assert.match(fixSql, /notify pgrst,\s*'reload schema'/i);
});

test("16. Protección contra edición accidental (palabra GUARDAR) y retorno desde el mapa para STUDENT y ASSISTED", () => {
  assert.equal(PROFILE_SAVE_CONFIRM_WORD, "GUARDAR");
  assert.equal(isProfileSaveConfirmed("GUARDAR"), true);
  assert.equal(isProfileSaveConfirmed("  guardar "), true);
  assert.equal(isProfileSaveConfirmed(""), false);
  assert.equal(isProfileSaveConfirmed("GUARDA"), false);
  assert.equal(isProfileSaveConfirmed(null), false);
  assert.match(getProfileSaveConfirmationError(), /GUARDAR/);

  const sidebarSqlPath = path.resolve(__dirname, "../src/components/sidebar/Sidebar.tsx");
  const sidebarCode = fs.readFileSync(sidebarSqlPath, "utf8");
  assert.match(sidebarCode, /role === UserRole\.STUDENT/);
  assert.match(sidebarCode, /href="\/student\/explore"/);
  assert.match(sidebarCode, /role === UserRole\.ASSISTED/);
  assert.match(sidebarCode, /href="\/assisted\/profile"/);
});

test("17. Los destinos del responsable avanzan de pendiente a llegada, y la UI incluye controles accesibles", () => {
  assert.deepEqual(getGuardianDestinationTransition("PENDING"), {
    status: "ACCEPTED",
    timestamp: "accepted_at",
    actionLabel: "Aceptar destino",
  });
  assert.deepEqual(getGuardianDestinationTransition("ACCEPTED"), {
    status: "IN_PROGRESS",
    timestamp: "started_at",
    actionLabel: "Iniciar recorrido",
  });
  assert.deepEqual(getGuardianDestinationTransition("IN_PROGRESS"), {
    status: "ARRIVED",
    timestamp: "arrived_at",
    actionLabel: "Marcar llegada",
  });
  assert.equal(getGuardianDestinationTransition("ARRIVED"), null);
  assert.equal(getGuardianDestinationTransition("CANCELLED"), null);
  assert.equal(getGuardianDestinationTransition("EXPIRED"), null);

  const now = Date.parse("2026-12-01T12:00:00.000Z");
  assert.equal(isGuardianDestinationExpired("2026-12-01T12:01:00.000Z", now), false);
  assert.equal(isGuardianDestinationExpired("2026-12-01T12:00:00.000Z", now), true);
  assert.equal(isGuardianDestinationExpired("invalid-date", now), true);
  assert.equal(getGuardianDestinationStatusLabel("PENDING", true), "Vencido");
  assert.equal(getGuardianDestinationStatusLabel("ARRIVED", true), "Llegaste");

  const studentPath = path.resolve(__dirname, "../src/components/student/StudentProfileDashboard.tsx");
  const assistedPath = path.resolve(__dirname, "../src/components/assisted/AssistedProfileDashboard.tsx");
  const destinationPanelPath = path.resolve(__dirname, "../src/components/location/GuardianDestinationsPanel.tsx");
  const responsiblePath = path.resolve(__dirname, "../src/components/parent/ResponsibleDashboard.tsx");
  const studentCode = fs.readFileSync(studentPath, "utf8");
  const assistedCode = fs.readFileSync(assistedPath, "utf8");
  const destinationPanelCode = fs.readFileSync(destinationPanelPath, "utf8");
  const responsibleCode = fs.readFileSync(responsiblePath, "utf8");
  const infoBadgeCode = fs.readFileSync(path.resolve(__dirname, "../src/components/map/InfoBadge.tsx"), "utf8");
  const statsGridCode = fs.readFileSync(path.resolve(__dirname, "../src/components/stats/StatsGrid.tsx"), "utf8");

  assert.match(studentCode, /<GuardianDestinationsPanel dependentId=\{user\?\.id \?\? ""\}/);
  assert.match(assistedCode, /<GuardianDestinationsPanel dependentId=\{user\.id\}/);
  assert.match(destinationPanelCode, /\.eq\("dependent_id", dependentId\)/);
  assert.match(destinationPanelCode, /Abrir indicaciones/);
  assert.match(responsibleCode, /rpc\("revoke_location_share"/);
  assert.match(responsibleCode, /Revocar permiso/);
  assert.match(responsibleCode, /border-accent-red\/50 bg-white[^"]*text-accent-red/);
  assert.match(infoBadgeCode, /text-xs text-gray-400/);
  assert.match(statsGridCode, /text-\[11px\] text-gray-600/);
  assert.doesNotMatch(infoBadgeCode, /#a0a4b0|#6b7280/);
});

test("18. Flujo completo SOS: emisión por STUDENT y ASSISTED (con y sin coordenadas), deduplicación, atención del responsable y location_shares intacto", async () => {
  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-sos", "PARENT");
  env.seedAuthAccount("student-sos", "STUDENT");
  env.seedAuthAccount("assisted-sos", "ASSISTED");

  const parentClient = env.createSessionClient("parent-sos");
  const studentClient = env.createSessionClient("student-sos");
  const assistedClient = env.createSessionClient("assisted-sos");

  // Antes de vincular, el menor no puede emitir alerta SOS huérfana
  const unlinkedAttempt = await triggerSafetyAlertForSession(studentClient, {
    alertType: "SOS",
    message: "Necesito ayuda",
  });
  assert.equal(unlinkedAttempt.data, null);
  assert.match(unlinkedAttempt.error ?? "", /responsable vinculada/i);

  // Vincular tanto al estudiante como a la persona asistida con parent-sos
  const studentCode = await generateDependentLinkCodeForSession(studentClient);
  await redeemDependentLinkCodeForSession(parentClient, studentCode.data.code, "Madre");

  const assistedCode = await generateDependentLinkCodeForSession(assistedClient);
  await redeemDependentLinkCodeForSession(parentClient, assistedCode.data.code, "Hija cuidadora");

  // Un responsable no puede disparar alertas SOS (solo cuentas STUDENT / ASSISTED)
  const parentTriggerAttempt = await triggerSafetyAlertForSession(parentClient, { alertType: "SOS" });
  assert.equal(parentTriggerAttempt.data, null);
  assert.match(parentTriggerAttempt.error ?? "", /menor o persona asistida/i);

  // El estudiante envía alerta SOS con coordenadas puntuales opcionales
  const studentSos = await triggerSafetyAlertForSession(studentClient, {
    alertType: "SOS",
    message: "Estoy afuera de la farmacia Guadalajara",
    latitude: 20.6736,
    longitude: -103.344,
    accuracy: 18,
  });
  assert.equal(studentSos.error, null);
  assert.equal(studentSos.data?.status, "ACTIVE");
  assert.equal(studentSos.data?.deduplicated, false);

  // Deduplicación anti-spam si pulsa dos veces en menos de 30 segundos
  const duplicateSos = await triggerSafetyAlertForSession(studentClient, {
    alertType: "SOS",
    message: "Estoy afuera de la farmacia Guadalajara",
  });
  assert.equal(duplicateSos.error, null);
  assert.equal(duplicateSos.data?.alertId, studentSos.data?.alertId);
  assert.equal(duplicateSos.data?.deduplicated, true);

  // La persona asistida envía solicitud de apoyo sin coordenadas GPS
  env.advanceMinutes(1);
  const assistedHelp = await triggerSafetyAlertForSession(assistedClient, {
    alertType: "HELP_REQUEST",
    message: "Me desorienté, ¿puedes llamarme?",
  });
  assert.equal(assistedHelp.error, null);
  assert.equal(assistedHelp.data?.alertType, "HELP_REQUEST");

  // Ninguna alerta creó ni activó registros en location_shares
  assert.equal(env.db.locationShares.size, 0);

  // El responsable consulta su bandeja y ve ambas alertas pendientes ordenadas
  const parentInbox = await loadSafetyAlertsForSession(parentClient);
  assert.equal(parentInbox.error, null);
  assert.equal(parentInbox.data?.length, 2);
  assert.equal(countPendingSafetyAlerts(parentInbox.data), 2);
  assert.equal(getSafetyAlertTypeLabel("SOS"), "Alerta SOS urgente");
  assert.equal(getSafetyAlertTypeLabel("HELP_REQUEST"), "Solicitud de apoyo");

  // Un dependiente NO puede marcar su propia alerta como ACKNOWLEDGED
  const illegalStudentAck = await updateSafetyAlertStatusForSession(
    studentClient,
    studentSos.data.alertId,
    "ACKNOWLEDGED"
  );
  assert.equal(illegalStudentAck.data, null);
  assert.match(illegalStudentAck.error ?? "", /responsable/i);

  // El responsable marca la alerta SOS del menor como ACKNOWLEDGED ("En atención")
  const ackRes = await updateSafetyAlertStatusForSession(
    parentClient,
    studentSos.data.alertId,
    "ACKNOWLEDGED"
  );
  assert.equal(ackRes.error, null);
  assert.equal(ackRes.data?.status, "ACKNOWLEDGED");

  const studentViewAfterAck = await loadSafetyAlertsForSession(studentClient, {
    dependentId: "student-sos",
  });
  assert.equal(studentViewAfterAck.data?.[0].status, "ACKNOWLEDGED");
  assert.equal(
    getSafetyAlertStatusLabel(studentViewAfterAck.data?.[0].status),
    "En atención por responsable"
  );

  // El responsable resuelve la alerta SOS del menor
  const resolveByParent = await updateSafetyAlertStatusForSession(
    parentClient,
    studentSos.data.alertId,
    "RESOLVED"
  );
  assert.equal(resolveByParent.error, null);
  assert.equal(resolveByParent.data?.status, "RESOLVED");

  // La persona asistida cierra su propia alerta cuando ya está bien
  const resolveByAssisted = await updateSafetyAlertStatusForSession(
    assistedClient,
    assistedHelp.data.alertId,
    "RESOLVED"
  );
  assert.equal(resolveByAssisted.error, null);
  assert.equal(resolveByAssisted.data?.status, "RESOLVED");

  const finalInbox = await loadSafetyAlertsForSession(parentClient);
  assert.equal(countPendingSafetyAlerts(finalInbox.data), 0);
});

test("19. Aislamiento RLS en safety_alerts y validación de entrada: otro responsable no puede leer ni atender alertas ajenas", async () => {
  assert.equal(validateSafetyAlertInput({ latitude: 20.6, longitude: null }).valid, false);
  assert.equal(validateSafetyAlertInput({ latitude: 120, longitude: -103.3 }).valid, false);
  assert.equal(validateSafetyAlertInput({ message: "a".repeat(301) }).valid, false);

  const env = createMockSupabaseEnvironment();
  env.seedAuthAccount("parent-owner-sos", "PARENT");
  env.seedAuthAccount("tutor-other-sos", "TUTOR");
  env.seedAuthAccount("student-protected-sos", "STUDENT");

  const ownerClient = env.createSessionClient("parent-owner-sos");
  const intruderClient = env.createSessionClient("tutor-other-sos");
  const studentClient = env.createSessionClient("student-protected-sos");

  const link = await generateDependentLinkCodeForSession(studentClient);
  await redeemDependentLinkCodeForSession(ownerClient, link.data.code, "Padre");

  const createdAlert = await triggerSafetyAlertForSession(studentClient, {
    alertType: "SOS",
    message: "Alerta privada",
    latitude: 20.67,
    longitude: -103.35,
  });
  assert.equal(createdAlert.error, null);

  // El tutor intruso no ve ninguna alerta ni siquiera filtrando por dependentId
  const intruderRead = await loadSafetyAlertsForSession(intruderClient, {
    dependentId: "student-protected-sos",
  });
  assert.equal(intruderRead.error, null);
  assert.equal(intruderRead.data?.length, 0);

  // El tutor intruso tampoco puede cambiar el estado de la alerta
  const intruderAck = await updateSafetyAlertStatusForSession(
    intruderClient,
    createdAlert.data.alertId,
    "ACKNOWLEDGED"
  );
  assert.equal(intruderAck.data, null);
  assert.match(intruderAck.error ?? "", /autorización/i);

  // Sigue ACTIVE para el padre legítimo
  const ownerRead = await loadSafetyAlertsForSession(ownerClient);
  assert.equal(ownerRead.data?.length, 1);
  assert.equal(ownerRead.data?.[0].status, "ACTIVE");
});

test("20. Migración 202612070001 y suscripciones Supabase Realtime activas en paneles de responsable, estudiante, asistido y destinos", () => {
  const migrationPath = path.resolve(
    __dirname,
    "../supabase/migrations/202612070001_safety_alerts_and_realtime.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");

  assert.match(sql, /create table if not exists public\.safety_alerts/i);
  assert.match(sql, /alter table public\.safety_alerts enable row level security/i);
  assert.match(sql, /create or replace function public\.trigger_safety_alert/i);
  assert.match(sql, /create or replace function public\.update_safety_alert_status/i);
  assert.doesNotMatch(sql, /insert\s+into\s+public\.location_shares/i);
  assert.doesNotMatch(sql, /update\s+public\.location_shares/i);
  for (const table of [
    "safety_alerts",
    "guardian_destinations",
    "guardian_relationships",
    "student_profiles",
    "assisted_profiles",
  ]) {
    assert.match(sql, new RegExp(`'${table}'`));
  }
  assert.match(sql, /supabase_realtime/i);
  assert.match(sql, /notify pgrst,\s*'reload schema'/i);

  const sosPanelCode = fs.readFileSync(
    path.resolve(__dirname, "../src/components/location/SafetyAlertButtonPanel.tsx"),
    "utf8"
  );
  const destPanelCode = fs.readFileSync(
    path.resolve(__dirname, "../src/components/location/GuardianDestinationsPanel.tsx"),
    "utf8"
  );
  const studentCode = fs.readFileSync(
    path.resolve(__dirname, "../src/components/student/StudentProfileDashboard.tsx"),
    "utf8"
  );
  const assistedCode = fs.readFileSync(
    path.resolve(__dirname, "../src/components/assisted/AssistedProfileDashboard.tsx"),
    "utf8"
  );
  const responsibleCode = fs.readFileSync(
    path.resolve(__dirname, "../src/components/parent/ResponsibleDashboard.tsx"),
    "utf8"
  );

  assert.match(sosPanelCode, /table:\s*"safety_alerts"/);
  assert.match(destPanelCode, /table:\s*"guardian_destinations"/);
  assert.match(studentCode, /<SafetyAlertButtonPanel/);
  assert.match(studentCode, /table:\s*"student_profiles"/);
  assert.match(assistedCode, /<SafetyAlertButtonPanel/);
  assert.match(assistedCode, /table:\s*"assisted_profiles"/);
  assert.match(responsibleCode, /table:\s*"safety_alerts"/);
  assert.match(responsibleCode, /table:\s*"guardian_destinations"/);
  assert.match(responsibleCode, /table:\s*"student_profiles"/);
  assert.match(responsibleCode, /table:\s*"assisted_profiles"/);
});

test("21. Dataset enriquecido de POIs (OpenStreetMap ZMG): 578 puntos válidos, IDs únicos, sin referencias UNE ni nombres genéricos vacíos", () => {
  const validTypes = new Set([
    "hospital",
    "comisaria",
    "justicia_mujer",
    "punto_purpura",
    "modulo_uni",
    "totem_c5",
    "sendero_seguro",
    "refugio",
    "cajero_seguro",
    "farmacia_24h",
    "estacionamiento_vigilado",
  ]);
  const validLevels = new Set(["safe", "caution", "critical"]);

  assert.equal(POI_DATA.length, 578);
  assert.ok(POI_DATA.length >= 550 && POI_DATA.length <= 700);

  const ids = new Set();
  const baseCount = POI_DATA.filter((p) => p.id < 2000).length;
  const osmCount = POI_DATA.filter((p) => p.id >= 2001).length;
  assert.equal(baseCount, 314);
  assert.equal(osmCount, 264);

  for (const poi of POI_DATA) {
    assert.equal(ids.has(poi.id), false, `Duplicate POI id: ${poi.id}`);
    ids.add(poi.id);

    assert.equal(validTypes.has(poi.type), true, `Invalid POI type: ${poi.type}`);
    assert.equal(validLevels.has(poi.level), true, `Invalid POI level: ${poi.level}`);
    assert.ok(poi.name.trim().length >= 3, `Short POI name at id ${poi.id}`);
    assert.doesNotMatch(poi.name, /^(hospital|parque|estacionamiento|farmacia)$/i);
    assert.doesNotMatch(poi.name, /\bune\b|universidad de especialidades/i);
    assert.doesNotMatch(poi.description, /\bune\b|universidad de especialidades/i);
    assert.ok(
      Number.isFinite(poi.lat) && poi.lat >= 20.3 && poi.lat <= 20.85,
      `Latitude out of ZMG range at id ${poi.id}: ${poi.lat}`
    );
    assert.ok(
      Number.isFinite(poi.lng) && poi.lng >= -103.6 && poi.lng <= -103.0,
      `Longitude out of ZMG range at id ${poi.id}: ${poi.lng}`
    );
  }
});
