// ══════════════════════════════════════════════
//  src/constants/map.ts — Configuración del mapa
// ══════════════════════════════════════════════

import type { ZoneStyle, SecurityLevel } from "@/types";

// Centro de Guadalajara
export const GDL_CENTER: [number, number] = [20.676, -103.347];
export const DEFAULT_ZOOM = 13;
export const MAP_RADIUS_KM = 50;

const KM_PER_DEG_LAT = 111.32;
const latDelta = MAP_RADIUS_KM / KM_PER_DEG_LAT;
const lngDelta =
  MAP_RADIUS_KM /
  (KM_PER_DEG_LAT * Math.cos((GDL_CENTER[0] * Math.PI) / 180));

export const MAP_BOUNDS_50KM: [[number, number], [number, number]] = [
  [GDL_CENTER[0] - latDelta, GDL_CENTER[1] - lngDelta],
  [GDL_CENTER[0] + latDelta, GDL_CENTER[1] + lngDelta],
];

export const MAP_MIN_ZOOM = 11;
export const MAP_MAX_ZOOM = 19;

export function clampToMapBounds([lat, lng]: [number, number]): [number, number] {
  const [[south, west], [north, east]] = MAP_BOUNDS_50KM;
  const clampedLat = Math.min(Math.max(lat, south), north);
  const clampedLng = Math.min(Math.max(lng, west), east);
  return [clampedLat, clampedLng];
}

// Tiles de CartoDB
export const TILE_URLS = {
  dark: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  light: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
} as const;

export const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
// Estilos por nivel de seguridad
export const ZONE_STYLES: Record<SecurityLevel, ZoneStyle> = {
  safe: {
    color: "#39745F",
    fillColor: "#E3F0EB",
    fillOpacity: 0.15,
    weight: 2,
  },
  caution: {
    color: "#A65F16",
    fillColor: "#FFF0D5",
    fillOpacity: 0.15,
    weight: 2,
  },
  critical: {
    color: "#8F2D3A",
    fillColor: "#F8E3E6",
    fillOpacity: 0.18,
    weight: 2,
  },
};

export const ZONE_HALO_STYLES: Record<SecurityLevel, ZoneStyle> = {
  safe: {
    color: "#39745F",
    fillColor: "#E3F0EB",
    fillOpacity: 0.06,
    weight: 12,
  },
  caution: {
    color: "#A65F16",
    fillColor: "#FFF0D5",
    fillOpacity: 0.07,
    weight: 12,
  },
  critical: {
    color: "#8F2D3A",
    fillColor: "#F8E3E6",
    fillOpacity: 0.08,
    weight: 12,
  },
};

export const ZONE_FILL_STYLES: Record<SecurityLevel, ZoneStyle> = {
  safe: {
    color: "#39745F",
    fillColor: "#E3F0EB",
    fillOpacity: 0.22,
    weight: 1,
  },
  caution: {
    color: "#A65F16",
    fillColor: "#FFF0D5",
    fillOpacity: 0.24,
    weight: 1,
  },
  critical: {
    color: "#8F2D3A",
    fillColor: "#F8E3E6",
    fillOpacity: 0.27,
    weight: 1,
  },
};

// Colores para popups según nivel
export const LEVEL_COLORS: Record<SecurityLevel, string> = {
  safe: "#39745F",
  caution: "#A65F16",
  critical: "#8F2D3A",
};

// Labels legibles para el usuario
export const LEVEL_LABELS: Record<SecurityLevel, string> = {
  safe: "Zona Segura",
  caution: "Zona de Precaución",
  critical: "Zona Crítica",
};
