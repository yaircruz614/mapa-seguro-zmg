// Índices R documentados en los comentarios de zones.geojson.ts.
// Son estimaciones de prototipo, no mediciones oficiales.
export const ZONE_RISK_SCORES: Record<string, number> = {
  "Providencia / Americana": 0.18,
  "Zona Centro Histórico": 0.52,
  "Analco / San Juan de Dios": 0.58,
  "Col. Independencia": 0.78,
  "Oblatos / Tetlán": 0.75,
  "Huentitán El Alto": 0.42,
  "San Andrés / Rancho Nuevo": 0.48,
  "Zona Minerva / Lafayette": 0.15,
  "Col. Reforma / Jardines Alcalde": 0.4,
  "Zona Olímpica / Miravalle": 0.72,
  "Zona Industrial 8 de Julio": 0.65,
  "Agua Azul / Parque Revolución": 0.3,
  "Col. Ferrocarril / Circunvalación": 0.73,
  "Colinas de la Normal": 0.25,
  "Corredor Federalismo Norte": 0.32,
  "Gobernador Curiel / Zona Industrial": 0.62,
  "González Gallo / Zona Estadios": 0.45,
  "Periférico Sur GDL": 0.55,
  "Lomas del Cuatro": 0.55,
  "Santa Cecilia / Guadalupana": 0.5,
  "Zapopan Centro": 0.45,
  "Andares / Puerta de Hierro": 0.12,
  "Chapalita / Ciudad del Sol": 0.2,
  Tabachines: 0.55,
  "Santa Margarita": 0.5,
  Tesistán: 0.55,
  "Arcos de Guadalupe": 0.22,
  "Colonia Seattle / La Tuzanía": 0.48,
  "Nuevo México / Atemajac": 0.42,
  "Real del Valle / Santa Fe Zapopan": 0.25,
  "Parque Metropolitano / Los Colomos": 0.14,
  "Corredor Patria-Periférico": 0.28,
  "Colli Urbano": 0.4,
  "Zona Estadio Akron": 0.32,
  "Zona CUCEA / Valle de los Molinos": 0.28,
  "Tlaquepaque Centro": 0.5,
  "Las Juntas / Zona Industrial": 0.6,
  "Santa Anita": 0.45,
  "Revolución / Lázaro Cárdenas": 0.58,
  Toluquilla: 0.55,
  "López Mateos Sur / Tlaquepaque nuevo": 0.35,
  "Tonalá Centro": 0.5,
  Coyula: 0.72,
  "Loma Dorada": 0.4,
  Zalatitán: 0.48,
  "Puente Grande": 0.8,
  "Tlajomulco Cabecera": 0.5,
  "Hacienda Santa Fe / Chulavista": 0.4,
  "Corredor López Mateos Sur / La Rioja": 0.3,
  "San Agustín": 0.55,
  "Fraccionamientos sur (Valle de los Naranjos)": 0.42,
  "El Salto Centro": 0.78,
  "Las Pintas / Zona Industrial El Salto": 0.82,
  "Zapotlanejo Centro": 0.45,
  Juanacatlán: 0.38,
  "Ixtlahuacán de los Membrillos": 0.42,
};

function normalizeZoneName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function getZoneRiskScore(name: string): number | undefined {
  const normalizedName = normalizeZoneName(name);
  const entries = Object.entries(ZONE_RISK_SCORES);
  const exactEntry = entries.find(
    ([key]) => normalizeZoneName(key) === normalizedName
  );
  if (exactEntry) return exactEntry[1];

  return entries
    .filter(([key]) => {
      const normalizedKey = normalizeZoneName(key);
      return (
        normalizedName.includes(normalizedKey) ||
        normalizedKey.includes(normalizedName)
      );
    })
    .sort(([first], [second]) => second.length - first.length)[0]?.[1];
}
