"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import { ZONES_GEOJSON } from "@/data/zones.geojson";
import { getZoneRiskScore } from "@/data/zone-risk-scores";
import { useMapState } from "@/contexts/MapContext";
import type { ActiveZones } from "@/types";

const HEATMAP_PANE = "risk-heatmap";
const GRID_COLUMNS = 42;
const GRID_ROWS = 34;

const COLORS = {
  safe: [57, 116, 95],
  caution: [193, 122, 33],
  critical: [143, 45, 58],
} as const;

interface RiskPoint {
  lat: number;
  lng: number;
  score: number;
}

function getCenter(feature: (typeof ZONES_GEOJSON.features)[number]) {
  const coordinates = feature.geometry.coordinates[0];
  const latitudes = coordinates.map(([, lat]) => lat);
  const longitudes = coordinates.map(([lng]) => lng);

  return {
    lat: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
    lng: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
  };
}

function getRiskPoints(visibleLevels: ActiveZones): RiskPoint[] {
  return ZONES_GEOJSON.features.flatMap((feature) => {
    if (!visibleLevels[feature.properties.level]) return [];
    const score = getZoneRiskScore(feature.properties.name);
    if (score === undefined) return [];
    const center = getCenter(feature);
    return [{ ...center, score }];
  });
}

function interpolateScore(
  lat: number,
  lng: number,
  points: RiskPoint[]
): number {
  const weightedPoints = points
    .map((point) => {
      const distance = Math.hypot(
        (point.lat - lat) * 1.05,
        (point.lng - lng) * Math.cos((lat * Math.PI) / 180)
      );
      return { distance, score: point.score };
    })
    .sort((first, second) => first.distance - second.distance)
    .slice(0, 8);

  if (weightedPoints[0].distance < 0.0001) return weightedPoints[0].score;

  let weightedScore = 0;
  let totalWeight = 0;
  weightedPoints.forEach(({ distance, score }) => {
    const weight = 1 / Math.pow(distance, 2);
    weightedScore += score * weight;
    totalWeight += weight;
  });

  return weightedScore / totalWeight;
}

function getColor(score: number): string {
  const start = score < 0.35 ? COLORS.safe : COLORS.caution;
  const end = score < 0.35 ? COLORS.caution : COLORS.critical;
  const rangeStart = score < 0.35 ? 0 : 0.35;
  const progress = Math.min(1, Math.max(0, (score - rangeStart) / 0.35));
  const color = start.map((channel, index) =>
    Math.round(channel + (end[index] - channel) * progress)
  );
  return `rgb(${color.join(",")})`;
}

function updateHeatmap(
  map: LeafletMap,
  svg: SVGSVGElement,
  visibleLevels: ActiveZones
) {
  const points = getRiskPoints(visibleLevels);
  const size = map.getSize();
  svg.setAttribute("width", `${size.x}`);
  svg.setAttribute("height", `${size.y}`);
  svg.setAttribute("viewBox", `0 0 ${size.x} ${size.y}`);
  svg.replaceChildren();

  if (points.length === 0) return;

  const latitudes = points.map((point) => point.lat);
  const longitudes = points.map((point) => point.lng);
  const south = Math.min(...latitudes) - 0.018;
  const north = Math.max(...latitudes) + 0.018;
  const west = Math.min(...longitudes) - 0.018;
  const east = Math.max(...longitudes) + 0.018;
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const blur = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "filter"
  );
  blur.id = "risk-surface-blur";
  blur.innerHTML = '<feGaussianBlur stdDeviation="13" />';
  defs.appendChild(blur);
  svg.appendChild(defs);

  const surface = document.createElementNS(
    "http://www.w3.org/2000/svg",
    "g"
  );
  surface.setAttribute("filter", "url(#risk-surface-blur)");
  surface.setAttribute("opacity", "0.68");
  svg.appendChild(surface);

  for (let row = 0; row < GRID_ROWS; row += 1) {
    for (let column = 0; column < GRID_COLUMNS; column += 1) {
      const lat = south + ((north - south) * (row + 0.5)) / GRID_ROWS;
      const lng = west + ((east - west) * (column + 0.5)) / GRID_COLUMNS;
      const northWest = map.latLngToContainerPoint([
        south + ((north - south) * row) / GRID_ROWS,
        west + ((east - west) * column) / GRID_COLUMNS,
      ]);
      const southEast = map.latLngToContainerPoint([
        south + ((north - south) * (row + 1)) / GRID_ROWS,
        west + ((east - west) * (column + 1)) / GRID_COLUMNS,
      ]);
      const cell = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "rect"
      );
      cell.setAttribute("x", `${Math.min(northWest.x, southEast.x)}`);
      cell.setAttribute("y", `${Math.min(northWest.y, southEast.y)}`);
      cell.setAttribute("width", `${Math.abs(southEast.x - northWest.x) + 2}`);
      cell.setAttribute("height", `${Math.abs(southEast.y - northWest.y) + 2}`);
      cell.setAttribute("fill", getColor(interpolateScore(lat, lng, points)));
      surface.appendChild(cell);
    }
  }
}

export default function RiskHeatmapLayer() {
  const map = useMap();
  const { zones } = useMapState();

  useEffect(() => {
    const pane = map.createPane(HEATMAP_PANE);
    pane.style.zIndex = "380";
    pane.style.pointerEvents = "none";

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.position = "absolute";
    svg.style.left = "0";
    svg.style.top = "0";
    pane.appendChild(svg);

    const redraw = () => updateHeatmap(map, svg, zones);
    map.on("move zoom resize", redraw);
    redraw();

    return () => {
      map.off("move zoom resize", redraw);
      svg.remove();
    };
  }, [map, zones]);

  return null;
}
