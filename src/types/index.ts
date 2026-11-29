// ══════════════════════════════════════════════
//  src/types/index.ts — Tipos globales del proyecto
// ══════════════════════════════════════════════

// ── Seguridad ──
export type SecurityLevel = "safe" | "caution" | "critical";

// ── Tipos de Punto de Interés ──
export type POIType =
  | "hospital"
  | "comisaria"
  | "justicia_mujer"
  | "punto_purpura"
  | "modulo_uni"
  | "totem_c5"
  | "sendero_seguro"
  | "refugio"
  | "cajero_seguro"
  | "farmacia_24h"
  | "estacionamiento_vigilado";

// ── Género del usuario ──
export type Gender = "mujer" | "hombre" | "otro" | "";

export enum UserRole {
  ADMIN = "ADMIN",
  TUTOR = "TUTOR",
  STUDENT = "STUDENT",
  PARENT = "PARENT",
  ASSISTED = "ASSISTED",
}

export interface TutorProfile {
  specialties: string[];
  hourlyRate: number | null;
  isVerified: boolean;
}

export interface StudentProfile {
  fullName?: string | null;
  preferredName?: string | null;
  birthDate?: string | null;
  city?: string | null;
  contactPhone?: string | null;
  bloodType?: string | null;
  allergies?: string | null;
  medications?: string | null;
  medicalConditions?: string | null;
  supportNeeds?: string | null;
  emergencyNotes?: string | null;
  profileStatus?: "INCOMPLETE" | "PENDING" | "ACTIVE";
  educationLevel: string | null;
  goals: string | null;
  parentId: string | null;
}

export interface ParentProfile {
  relationship: string | null;
}

export interface AssistedProfile {
  fullName?: string | null;
  preferredName?: string | null;
  birthDate?: string | null;
  city?: string | null;
  contactPhone?: string | null;
  bloodType?: string | null;
  allergies?: string | null;
  medications?: string | null;
  medicalConditions?: string | null;
  supportNeeds?: string | null;
  emergencyNotes?: string | null;
  communicationPreferences?: string[];
  accessibilityNeeds?: string[];
  mobilityNeeds?: string[];
  orientationNotes?: string | null;
  profileStatus?: "INCOMPLETE" | "PENDING" | "ACTIVE";
}

// ── Punto de Interés ──
export interface PointOfInterest {
  id: number;
  name: string;
  type: POIType;
  icon: string;
  lat: number;
  lng: number;
  level: SecurityLevel;
  description: string;
}

// ── Configuración de cada filtro ──
export interface FilterConfig {
  key: POIType;
  label: string;
  icon: string;
  color: string;
}

// ── Perfil de usuario ──
export interface UserProfile {
  id?: string;
  name: string;
  email?: string;
  role?: UserRole | null;
  age: number | null;
  gender: Gender;
  tutorProfile?: TutorProfile | null;
  studentProfile?: StudentProfile | null;
  parentProfile?: ParentProfile | null;
}

// ── Estado de filtros activos ──
export type ActiveFilters = Record<POIType, boolean>;

// ── Estado de zonas visibles ──
export type ActiveZones = Record<SecurityLevel, boolean>;

// ── Propiedades de una zona GeoJSON ──
export interface ZoneProperties {
  name: string;
  level: SecurityLevel;
  rationale: string;
  riskScore?: number;
}

// ── Estilos de zona en el mapa ──
export interface ZoneStyle {
  color: string;
  fillColor: string;
  fillOpacity: number;
  weight: number;
}

// ── Stats del dashboard ──
export interface DashboardStats {
  safeZones: number;
  criticalZones: number;
  visiblePOI: number;
  activeAlerts: number;
}
