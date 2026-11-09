"use client";

import { Polygon, useMap } from "react-leaflet";
import { Fragment, useMemo } from "react";
import { ZONES_GEOJSON } from "@/data/zones.geojson";
import { getZoneRiskScore } from "@/data/zone-risk-scores";
import { useMapState } from "@/contexts/MapContext";
import type { ActiveZones, SecurityLevel } from "@/types";

const BLOB_PANE = "risk-blobs";
const BLOB_VERTICES = 32;

const BLOB_COLORS: Record<SecurityLevel, { fill: string; border: string }> = {
  safe: { fill: "#62A884", border: "#39745F" },
  caution: { fill: "#D99435", border: "#A65F16" },
  critical: { fill: "#BC4658", border: "#8F2D3A" },
};

function hash(value: string) {
  let result = 0;
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(result);
}

function getBounds(feature: (typeof ZONES_GEOJSON.features)[number]) {
  const coordinates = feature.geometry.coordinates[0];
  const latitudes = coordinates.map(([, lat]) => lat);
  const longitudes = coordinates.map(([lng]) => lng);

  return {
    south: Math.min(...latitudes),
    north: Math.max(...latitudes),
    west: Math.min(...longitudes),
    east: Math.max(...longitudes),
  };
}

function createBlob(
  feature: (typeof ZONES_GEOJSON.features)[number],
  scale: number
): [number, number][] {
  const bounds = getBounds(feature);
  const centerLat = (bounds.south + bounds.north) / 2;
  const centerLng = (bounds.west + bounds.east) / 2;
  const radiusLat = ((bounds.north - bounds.south) / 2) * scale;
  const radiusLng = ((bounds.east - bounds.west) / 2) * scale;
  const seed = hash(feature.properties.name);

  return Array.from({ length: BLOB_VERTICES }, (_, index) => {
    const angle = (index / BLOB_VERTICES) * Math.PI * 2;
    const wave =
      1 +
      Math.sin(angle * 3 + seed) * 0.1 +
      Math.cos(angle * 5 + seed * 0.7) * 0.07;
    const lat = centerLat + Math.sin(angle) * radiusLat * wave;
    const lng = centerLng + Math.cos(angle) * radiusLng * wave;
    return [lat, lng];
  });
}

function getBlobStyle(level: SecurityLevel, score: number) {
  const colors = BLOB_COLORS[level];
  return {
    pane: BLOB_PANE,
    color: colors.border,
    fillColor: colors.fill,
    fillOpacity: 0.24 + score * 0.16,
    opacity: 0.92,
    weight: 2,
    lineJoin: "round" as const,
  };
}

function getVisibleFeatures(zones: ActiveZones) {
  return ZONES_GEOJSON.features.flatMap((feature) => {
    if (!zones[feature.properties.level]) return [];
    const score = getZoneRiskScore(feature.properties.name);
    return score === undefined ? [] : [{ feature, score }];
  });
}

export default function RiskHeatmapLayer() {
  const map = useMap();
  const { zones } = useMapState();
  const visibleFeatures = useMemo(() => getVisibleFeatures(zones), [zones]);

  if (!map.getPane(BLOB_PANE)) {
    const pane = map.createPane(BLOB_PANE);
    pane.style.zIndex = "380";
    pane.style.pointerEvents = "none";
  }

  return (
    <>
      {visibleFeatures.map(({ feature, score }) => {
        const { level } = feature.properties;
        const blob = createBlob(feature, 1.08);
        const halo = createBlob(feature, 1.18);
        const style = getBlobStyle(level, score);

        return (
          <Fragment key={feature.properties.name}>
            <Polygon
              positions={halo}
              pathOptions={{
                pane: BLOB_PANE,
                color: style.color,
                fillColor: style.fillColor,
                fillOpacity: 0.07 + score * 0.04,
                opacity: 0.3,
                weight: 10,
                lineJoin: "round",
              }}
            />
            <Polygon
              positions={blob}
              pathOptions={style}
            />
          </Fragment>
        );
      })}
    </>
  );
}
