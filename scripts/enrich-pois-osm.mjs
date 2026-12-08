/**
 * scripts/enrich-pois-osm.mjs
 *
 * Descarga puntos de interés reales y verificados de OpenStreetMap (Overpass API)
 * para la Zona Metropolitana de Guadalajara (ZMG), los deduplica contra los puntos
 * existentes en src/data/poi.ts, asigna su nivel de referencia (safe / caution / critical)
 * cruzando con los polígonos de src/data/zones.geojson.ts y actualiza src/data/poi.ts
 * con un tope controlado por categoría para mantener fluidez en Leaflet sin clustering.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { POI_DATA } from "../src/data/poi.ts";
import { ZONES_GEOJSON } from "../src/data/zones.geojson.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const POI_FILE_PATH = path.resolve(ROOT_DIR, "src/data/poi.ts");

// Bounding box de la ZMG (sur, oeste, norte, este)
const ZMG_BBOX = "20.34,-103.55,20.80,-103.04";

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

// Topes controlados de NUEVOS puntos por categoría para mantener ~580-650 puntos totales
const MAX_ADDITIONS_PER_TYPE = {
  hospital: 40,
  comisaria: 30,
  justicia_mujer: 15,
  punto_purpura: 40,
  modulo_uni: 25,
  totem_c5: 35,
  sendero_seguro: 35,
  refugio: 18,
  cajero_seguro: 35,
  farmacia_24h: 45,
  estacionamiento_vigilado: 25,
};

const CATEGORY_META = {
  hospital: { icon: "🏥", header: "HOSPITALES", minSpacingMeters: 350 },
  comisaria: { icon: "🚔", header: "COMISARIAS", minSpacingMeters: 350 },
  justicia_mujer: { icon: "⚖️", header: "CENTROS DE JUSTICIA PARA MUJERES", minSpacingMeters: 300 },
  punto_purpura: { icon: "🟣", header: "PUNTOS PURPURA", minSpacingMeters: 350 },
  modulo_uni: { icon: "🎓", header: "MODULOS UNIVERSITARIOS", minSpacingMeters: 400 },
  totem_c5: { icon: "🆘", header: "TOTEMS C5", minSpacingMeters: 220 },
  sendero_seguro: { icon: "🛤️", header: "SENDEROS SEGUROS", minSpacingMeters: 450 },
  refugio: { icon: "🏠", header: "REFUGIOS / ALBERGUES", minSpacingMeters: 300 },
  cajero_seguro: { icon: "🏧", header: "CAJEROS SEGUROS", minSpacingMeters: 500 },
  farmacia_24h: { icon: "💊", header: "FARMACIAS 24H", minSpacingMeters: 450 },
  estacionamiento_vigilado: { icon: "🅿️", header: "ESTACIONAMIENTOS VIGILADOS", minSpacingMeters: 400 },
};

const ORDERED_TYPES = Object.keys(CATEGORY_META);

// Exclusión explícita de planteles UNE (retirados del proyecto) y nombres genéricos vacíos
const UNE_EXCLUSION_REGEX = /\bune\b|universidad de especialidades|centro universitario une/i;
const BARE_GENERIC_NAME_REGEX =
  /^(hospital|clinica|clínica|centro de salud|estacionamiento|parking|parque|jardín|jardin|area de juegos|área de juegos|farmacia|cajero|atm|banco|escuela|universidad)$/i;

function deterministicScore(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function cleanDisplayName(raw) {
  return String(raw ?? "")
    .replace(/^[.,;:\-–—\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function normalizeName(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function pointInPolygon(lat, lng, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonCentroid(ring) {
  let sumLng = 0;
  let sumLat = 0;
  const count = Math.max(1, ring.length - 1);
  for (let i = 0; i < count; i += 1) {
    sumLng += ring[i][0];
    sumLat += ring[i][1];
  }
  return { lat: sumLat / count, lng: sumLng / count };
}

const ZONES_WITH_CENTROID = ZONES_GEOJSON.features.map((feature) => ({
  name: feature.properties.name,
  level: feature.properties.level,
  ring: feature.geometry.coordinates[0],
  centroid: polygonCentroid(feature.geometry.coordinates[0]),
}));

function inferZoneContext(lat, lng) {
  for (const zone of ZONES_WITH_CENTROID) {
    if (pointInPolygon(lat, lng, zone.ring)) {
      return { level: zone.level, zoneName: zone.name };
    }
  }
  let bestLevel = "caution";
  let bestName = "";
  let bestDist = Infinity;
  for (const zone of ZONES_WITH_CENTROID) {
    const dist = haversineMeters(lat, lng, zone.centroid.lat, zone.centroid.lng);
    if (dist < bestDist) {
      bestDist = dist;
      bestLevel = zone.level;
      bestName = zone.name;
    }
  }
  return {
    level: bestDist <= 3500 ? bestLevel : "caution",
    zoneName: bestDist <= 4500 ? bestName : "",
  };
}

function buildOverpassQuery() {
  return `
[out:json][timeout:60];
(
  nwr["amenity"~"^(hospital|clinic|police|pharmacy|university|college|social_facility|courthouse)$"](${ZMG_BBOX});
  nwr["emergency"~"^(phone|access_point)$"](${ZMG_BBOX});
  nwr["man_made"="surveillance"]["operator"~"C5|Escudo|Guadalajara|Zapopan|Jalisco|Polic",i](${ZMG_BBOX});
  nwr["man_made"="surveillance"]["name"~"Tótem|Totem|C5|Pulso|Púrpura|Purpura|Pánico|Panico",i](${ZMG_BBOX});
  nwr["railway"~"^(station|tram_stop|subway_entrance)$"](${ZMG_BBOX});
  nwr["public_transport"="station"](${ZMG_BBOX});
  nwr["office"="government"]["name"~"Mujer|Justicia|Víctima|Victima|DIF|Fiscalía|Fiscalia|Violencia|Niñez",i](${ZMG_BBOX});
  nwr["amenity"="bank"]["name"](${ZMG_BBOX});
  nwr["amenity"="parking"]["name"](${ZMG_BBOX});
  nwr["leisure"="park"]["name"]["lit"="yes"](${ZMG_BBOX});
  nwr["leisure"="park"]["name"~"Parque|Bosque|Unidad Deportiva|Andador|Corredor|Jardín|Jardin|Paseo",i](${ZMG_BBOX});
);
out center tags;
`.trim();
}

async function fetchOverpassElements(query) {
  let lastError = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      console.log(`Consultando Overpass API: ${endpoint} ...`);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 65000);
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "MapaSeguroZMG-DataEnricher/1.0",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} from ${endpoint}`);
      }
      const json = await response.json();
      if (Array.isArray(json?.elements)) {
        console.log(`Recibidos ${json.elements.length} elementos crudos de OSM.`);
        return json.elements;
      }
    } catch (error) {
      lastError = error;
      console.warn(`Fallo en ${endpoint}: ${error.message}`);
    }
  }
  throw lastError ?? new Error("No se pudo conectar a ningún servidor Overpass.");
}

function formatAddressHint(tags) {
  const parts = [];
  const street = tags["addr:street"];
  const number = tags["addr:housenumber"];
  if (street) {
    parts.push(number ? `${street} ${number}` : street);
  }
  const suburb = tags["addr:suburb"] || tags["addr:neighbourhood"];
  if (suburb) {
    parts.push(`Col. ${suburb}`);
  }
  const city = tags["addr:city"] || tags["addr:municipality"];
  if (city) {
    parts.push(city);
  }
  return parts.slice(0, 2).join(", ");
}

function classifyElement(el) {
  const tags = el.tags ?? {};
  const rawName = cleanDisplayName(tags.name || tags["name:es"] || tags.official_name || "");
  const operator = cleanDisplayName(tags.operator || tags.brand || "");

  if (UNE_EXCLUSION_REGEX.test(rawName) || UNE_EXCLUSION_REGEX.test(operator)) {
    return null;
  }

  const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
  const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (lat < 20.34 || lat > 20.80 || lng < -103.55 || lng > -103.04) return null;

  const addrHint = formatAddressHint(tags);
  const { level, zoneName } = inferZoneContext(lat, lng);
  const locationLabel = tags.branch || tags["addr:street"] || tags["addr:suburb"] || zoneName || "";
  const suffix = addrHint ? ` (${addrHint}) — OSM` : " — Fuente: OpenStreetMap";

  // 1. Tótems C5 / teléfonos de emergencia / botones de pánico
  if (
    tags.emergency === "phone" ||
    tags.emergency === "access_point" ||
    (tags.man_made === "surveillance" &&
      (/C5|Escudo|Guadalajara|Zapopan|Jalisco|Polic/i.test(operator) ||
        /Tótem|Totem|C5|Pulso|Púrpura|Purpura|Pánico|Panico/i.test(rawName)))
  ) {
    const labelName =
      rawName ||
      (operator ? `Punto de Emergencia / Monitoreo (${operator})` : "") ||
      (addrHint ? `Punto de Emergencia — ${addrHint}` : `Punto de Emergencia OSM #${el.id}`);
    return {
      type: "totem_c5",
      name: labelName,
      lat,
      lng,
      level,
      priority: rawName ? 3 : 2,
      description: `Punto de auxilio / monitoreo registrado en OSM${suffix}`,
    };
  }

  // Para el resto de categorías exigimos nombre real descriptivo (no nombres genéricos sueltos)
  if (!rawName || rawName.length < 3) return null;
  if (BARE_GENERIC_NAME_REGEX.test(rawName) && !addrHint) return null;

  function withLocationIfGeneric(baseName, genericPattern) {
    if (genericPattern.test(baseName) && locationLabel) {
      return `${baseName} — ${locationLabel}`;
    }
    return baseName;
  }

  // 2. Centros de Justicia / Atención a Mujeres y Víctimas
  if (
    (tags.amenity === "courthouse" ||
      tags.office === "government" ||
      tags.amenity === "social_facility") &&
    /Mujer|Justicia|Víctima|Victima|Violencia|Igualdad|Ciudad Niñez|Fiscalía|Fiscalia/i.test(rawName)
  ) {
    return {
      type: "justicia_mujer",
      name: rawName,
      lat,
      lng,
      level,
      priority: addrHint ? 4 : 3,
      description: `Institución pública de atención y justicia${suffix}`,
    };
  }

  // 3. Comisarías y módulos policiales
  if (tags.amenity === "police") {
    const policeName = withLocationIfGeneric(
      rawName,
      /^(base de polic[ií]a|m[óo]dulo de seguridad( p[úu]blica)?|polic[ií]a municipal|comisar[ií]a)$/i
    );
    return {
      type: "comisaria",
      name: policeName,
      lat,
      lng,
      level,
      priority: addrHint ? 4 : 3,
      description: `Instalación policial / seguridad pública${suffix}`,
    };
  }

  // 4. Hospitales, clínicas públicas, Cruz Verde y Cruz Roja
  if (tags.amenity === "hospital" || tags.amenity === "clinic") {
    if (/veterinari|dental|optica|óptica|estetica|estética|spa\b/i.test(rawName)) {
      return null;
    }
    const isPublicOrMajor =
      /Hospital|Cruz Verde|Cruz Roja|IMSS|ISSSTE|Centro de Salud|UMF|HGZ|HGR|Urgencias/i.test(
        rawName
      );
    if (tags.amenity === "clinic" && !isPublicOrMajor) {
      return null;
    }
    const medName = withLocationIfGeneric(
      rawName,
      /^(hospital|centro de salud|cruz verde|cruz roja( mexicana)?)$/i
    );
    return {
      type: "hospital",
      name: medName,
      lat,
      lng,
      level,
      priority: (isPublicOrMajor ? 3 : 2) + (addrHint ? 1 : 0),
      description: `${tags.amenity === "hospital" ? "Hospital / unidad médica" : "Clínica / unidad de urgencias"}${suffix}`,
    };
  }

  // 5. Estaciones de Mi Tren / Macrobús / Mi Macro Periférico (nodos de transporte masivo / Puntos Púrpura)
  if (
    tags.railway === "station" ||
    tags.railway === "tram_stop" ||
    tags.public_transport === "station"
  ) {
    if (/ferromex|carga/i.test(rawName) || /ferromex/i.test(operator)) return null;
    const isMassTransit =
      /SITEUR|Mi Tren|Tren Ligero|Macrobús|Macrobus|Mi Macro|Peribús|Peribus/i.test(
        `${rawName} ${operator} ${tags.network ?? ""}`
      ) || tags.railway === "tram_stop" || tags.railway === "station";
    if (!isMassTransit) return null;
    const cleanStationName = /^Estaci[óo]n|^Punto P[úu]rpura/i.test(rawName)
      ? rawName
      : `Estación ${rawName}`;
    return {
      type: "punto_purpura",
      name: cleanStationName,
      lat,
      lng,
      level,
      priority: /SITEUR|Mi Tren|Macro/i.test(`${operator} ${tags.network ?? ""}`) ? 4 : 3,
      description: `Estación de transporte masivo ZMG${suffix}`,
    };
  }

  // 6. Campus y módulos universitarios / educación superior (sin UNE)
  if (tags.amenity === "university" || tags.amenity === "college") {
    if (!/Universidad|Centro Universitario|CUCE|CUCS|CUAA|CUCB|CUT|ITESO|Tecnológico|Tecnologico| Normal |Politécnico|Politecnico|CETI|UNIVA|UAG|UP\b|UVM|UNITEC|UTEG|Preparatoria/i.test(rawName)) {
      return null;
    }
    return {
      type: "modulo_uni",
      name: rawName,
      lat,
      lng,
      level,
      priority: addrHint ? 4 : 3,
      description: `Campus de educación superior${suffix}`,
    };
  }

  // 7. Refugios, albergues y centros asistenciales DIF
  if (tags.amenity === "social_facility") {
    if (!/Albergue|Refugio|Casa Hogar|DIF|Asilo|Casa de Descanso|Casa de Día|Migrante|Asistencia/i.test(rawName)) {
      return null;
    }
    return {
      type: "refugio",
      name: rawName,
      lat,
      lng,
      level,
      priority: addrHint ? 4 : 3,
      description: `Centro de asistencia social / albergue${suffix}`,
    };
  }

  // 8. Farmacias 24h y cadenas con servicio nocturno
  if (tags.amenity === "pharmacy") {
    const is24h = tags.opening_hours === "24/7";
    const isMajorChain =
      /Farmacias? Guadalajara|Benavides|del Ahorro|San Pablo/i.test(`${rawName} ${tags.brand ?? ""}`);
    if (!is24h && !isMajorChain) return null;
    const displayName =
      locationLabel && !rawName.toLowerCase().includes(locationLabel.toLowerCase())
        ? `${rawName} — ${locationLabel}`
        : rawName;
    if (/^(farmacias? guadalajara|benavides|farmacias? del ahorro)$/i.test(displayName)) {
      return null;
    }
    return {
      type: "farmacia_24h",
      name: displayName,
      lat,
      lng,
      level,
      priority: (is24h ? 3 : 2) + (addrHint ? 1 : 0),
      description: `${is24h ? "Farmacia 24 horas verificada" : "Sucursal farmacéutica de cadena"}${suffix}`,
    };
  }

  // 9. Sucursales bancarias con cajero en zona resguardada
  if (tags.amenity === "bank") {
    if (!/BBVA|Bancomer|Banorte|Santander|Banamex|Citibanamex|HSBC|Scotiabank|Banregio|Bajío|Bajio|Inbursa|BanCoppel|Banco Azteca/i.test(`${rawName} ${tags.brand ?? ""}`)) {
      return null;
    }
    if (!locationLabel) return null;
    const baseBank = /^Cajero/i.test(rawName) ? rawName : `Cajero / Sucursal ${rawName}`;
    const displayName = baseBank.toLowerCase().includes(locationLabel.toLowerCase())
      ? baseBank
      : `${baseBank} — ${locationLabel}`;
    return {
      type: "cajero_seguro",
      name: displayName,
      lat,
      lng,
      level,
      priority: addrHint ? 4 : 3,
      description: `Cajero en sucursal bancaria establecida${suffix}`,
    };
  }

  // 10. Estacionamientos públicos / controlados
  if (tags.amenity === "parking") {
    if (tags.access === "private" || tags.access === "customers") return null;
    const controlled =
      tags.parking === "multi-storey" ||
      tags.parking === "underground" ||
      tags.fee === "yes" ||
      tags.supervised === "yes" ||
      Boolean(tags.surveillance) ||
      /Estacionamiento|Parking|Pension|Pensión|Plaza/i.test(rawName);
    if (!controlled) return null;
    let parkName = /^Estacionamiento/i.test(rawName) ? rawName : `Estacionamiento ${rawName}`;
    parkName = withLocationIfGeneric(parkName, /^estacionamiento$/i);
    if (/^estacionamiento$/i.test(parkName)) return null;
    return {
      type: "estacionamiento_vigilado",
      name: parkName,
      lat,
      lng,
      level,
      priority: (tags.parking === "multi-storey" || tags.parking === "underground" ? 3 : 2) + (addrHint ? 1 : 0),
      description: `Estacionamiento público registrado${suffix}`,
    };
  }

  // 11. Parques iluminados y corredores recreativos (Senderos Seguros)
  if (tags.leisure === "park") {
    if (rawName.length < 6 || /jard[íi]n vecinal sin nombre|camell[óo]n/i.test(rawName)) {
      return null;
    }
    if (/^(parque|jard[íi]n)$/i.test(rawName)) return null;
    const isLitOrMajor =
      tags.lit === "yes" ||
      /Parque|Bosque|Unidad Deportiva|Paseo|Andador|Corredor|Jardín|Jardin/i.test(rawName);
    if (!isLitOrMajor) return null;
    return {
      type: "sendero_seguro",
      name: rawName,
      lat,
      lng,
      level,
      priority: (tags.lit === "yes" ? 4 : 2) + (addrHint ? 1 : 0),
      description: `${tags.lit === "yes" ? "Parque / corredor con iluminación registrada" : "Espacio público recreativo ZMG"}${suffix}`,
    };
  }

  return null;
}

function serializePOI(poi) {
  const cleanName = poi.name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const cleanDesc = poi.description.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `  { id: ${poi.id}, name: "${cleanName}", type: "${poi.type}", icon: "${poi.icon}", lat: ${poi.lat.toFixed(4)}, lng: ${poi.lng.toFixed(4)}, level: "${poi.level}", description: "${cleanDesc}" },`;
}

async function main() {
  // Conservar intactos únicamente los POIs base (< 2000) para que el script sea idempotente
  const basePois = POI_DATA.filter((poi) => poi.id < 2000);
  console.log(`POIs base conservados intactos: ${basePois.length}`);

  const query = buildOverpassQuery();
  const elements = await fetchOverpassElements(query);

  const candidatesByType = new Map(ORDERED_TYPES.map((t) => [t, []]));

  for (const el of elements) {
    const classified = classifyElement(el);
    if (!classified) continue;
    candidatesByType.get(classified.type)?.push(classified);
  }

  const acceptedPois = [...basePois];
  const seenNormalizedNames = new Set(
    basePois.map((p) => `${p.type}::${normalizeName(p.name)}`)
  );
  let nextId = 2001;
  const addedCounts = {};

  for (const type of ORDERED_TYPES) {
    const candidates = candidatesByType.get(type) ?? [];
    // Priorizar puntos con dirección/etiquetas completas y distribución determinística sin sesgo alfabético A-J
    candidates.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      const hashA = deterministicScore(`${a.name}|${a.lat.toFixed(4)}|${a.lng.toFixed(4)}`);
      const hashB = deterministicScore(`${b.name}|${b.lat.toFixed(4)}|${b.lng.toFixed(4)}`);
      return hashA - hashB;
    });

    const maxToAdd = MAX_ADDITIONS_PER_TYPE[type] ?? 25;
    const minSpacing = CATEGORY_META[type].minSpacingMeters;
    const icon = CATEGORY_META[type].icon;
    let addedForType = 0;

    for (const candidate of candidates) {
      if (addedForType >= maxToAdd) break;

      const normCandidate = normalizeName(candidate.name);
      const nameKey = `${type}::${normCandidate}`;
      if (seenNormalizedNames.has(nameKey)) continue;

      const isDuplicate = acceptedPois.some((existing) => {
        const dist = haversineMeters(
          candidate.lat,
          candidate.lng,
          existing.lat,
          existing.lng
        );
        if (existing.type === type && dist < minSpacing) return true;
        if (dist < 85) return true;
        if (
          existing.type === type &&
          dist < 800 &&
          normalizeName(existing.name) === normCandidate
        ) {
          return true;
        }
        return false;
      });

      if (isDuplicate) continue;

      seenNormalizedNames.add(nameKey);
      acceptedPois.push({
        id: nextId++,
        name: candidate.name,
        type,
        icon,
        lat: Number(candidate.lat.toFixed(4)),
        lng: Number(candidate.lng.toFixed(4)),
        level: candidate.level,
        description: candidate.description,
      });
      addedForType += 1;
    }

    addedCounts[type] = addedForType;
  }

  // Generar archivo src/data/poi.ts agrupado por las 11 categorías
  const lines = [
    "// ══════════════════════════════════════════════",
    "//  src/data/poi.ts — Puntos de Interés ZMG",
    "//",
    "//  Dataset ampliado para la Zona Metropolitana",
    "//  de Guadalajara. Fuentes: INEGI, OpenStreetMap",
    "//  (Overpass API), sitios municipales y directorios",
    "//  IMSS/ISSSTE/SITEUR públicos.",
    "//  Última actualización OSM: diciembre 2026.",
    "//  Clasificación: datos base + puntos verificados OSM",
    "//  (ver DATASET_METADATA.md para detalle).",
    "// ══════════════════════════════════════════════",
    "",
    'import type { PointOfInterest } from "@/types";',
    "",
    "export const POI_DATA: PointOfInterest[] = [",
    "",
  ];

  for (const type of ORDERED_TYPES) {
    const group = acceptedPois.filter((p) => p.type === type);
    lines.push("  // ════════════════════════════════════════════");
    lines.push(`  //  ${CATEGORY_META[type].header}  (${group.length} puntos)`);
    lines.push("  // ════════════════════════════════════════════");
    lines.push("");
    for (const poi of group) {
      lines.push(serializePOI(poi));
    }
    lines.push("");
  }

  lines.push("];");
  lines.push("");

  fs.writeFileSync(POI_FILE_PATH, lines.join("\n"), "utf8");

  console.log("\nResumen de enriquecimiento OSM por categoría:");
  for (const type of ORDERED_TYPES) {
    const totalType = acceptedPois.filter((p) => p.type === type).length;
    console.log(
      `  - ${type.padEnd(25)} +${String(addedCounts[type]).padStart(2)} nuevos (total: ${totalType})`
    );
  }
  console.log(`\nTotal final de POIs en src/data/poi.ts: ${acceptedPois.length}`);
}

main().catch((err) => {
  console.error("Error al enriquecer POIs desde OpenStreetMap:", err);
  process.exit(1);
});
