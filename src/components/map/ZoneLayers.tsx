// ══════════════════════════════════════════════
//  src/components/map/ZoneLayers.tsx — Capas GeoJSON de zonas
// ══════════════════════════════════════════════

"use client";

import { GeoJSON } from "react-leaflet";
import { useMapState } from "@/contexts/MapContext";
import { ZONES_GEOJSON } from "@/data/zones.geojson";
import { ZONE_RISK_SCORES } from "@/data/zone-risk-scores";
import RiskHeatmapLayer from "./RiskHeatmapLayer";
import {
  LEVEL_LABELS,
  ZONE_FILL_STYLES,
  ZONE_HALO_STYLES,
  ZONE_STYLES,
} from "@/constants/map";
import type { ZoneProperties } from "@/types";

export default function ZoneLayers() {
  const { zones } = useMapState();

  // Filtrar solo las zonas activas
  const visibleFeatures = ZONES_GEOJSON.features.filter(
    (f) => zones[f.properties.level]
  );

  const filteredGeoJSON = {
    ...ZONES_GEOJSON,
    features: visibleFeatures,
  };

  const layerProps = (feature: GeoJSON.Feature | undefined) =>
    feature?.properties as ZoneProperties;

  return (
    <>
      <RiskHeatmapLayer />
      <GeoJSON
        key={`zone-halo-${JSON.stringify(zones)}`}
        data={filteredGeoJSON as GeoJSON.FeatureCollection}
        interactive={false}
        style={(feature) => ZONE_HALO_STYLES[layerProps(feature).level]}
      />
      <GeoJSON
        key={`zone-fill-${JSON.stringify(zones)}`}
        data={filteredGeoJSON as GeoJSON.FeatureCollection}
        interactive={false}
        style={(feature) => ZONE_FILL_STYLES[layerProps(feature).level]}
      />
      <GeoJSON
        key={`zone-boundary-${JSON.stringify(zones)}`}
        data={filteredGeoJSON as GeoJSON.FeatureCollection}
        style={(feature) => ZONE_STYLES[layerProps(feature).level]}
        onEachFeature={(feature, layer) => {
          const props = feature.properties as ZoneProperties;
          layer.bindPopup(
            `<div style="font-family:'DM Sans',sans-serif;max-width:280px">
              <div style="font-weight:700;font-size:14px;margin-bottom:4px">${props.name}</div>
              <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:${ZONE_STYLES[props.level].color};margin-bottom:6px">
                ${LEVEL_LABELS[props.level]}
              </div>
              <div style="font-size:11px;color:#66757B;margin-bottom:6px">
                Índice de prototipo: ${ZONE_RISK_SCORES[props.name]?.toFixed(2) ?? "No disponible"} (estimado)
              </div>
              ${props.rationale ? `<div style="font-size:12px;color:#54656B;line-height:1.4;border-top:1px solid #D5E0E3;padding-top:6px">${props.rationale}</div>` : ""}
            </div>`
          );
        }}
      />
    </>
  );
}
