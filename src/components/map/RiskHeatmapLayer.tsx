"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";
import { ZONES_GEOJSON } from "@/data/zones.geojson";
import { ZONE_RISK_SCORES } from "@/data/zone-risk-scores";
import { useMapState } from "@/contexts/MapContext";

const HEATMAP_PANE = "risk-heatmap";

function getColor(score: number): string {
  if (score < 0.35) return "#39745F";
  if (score < 0.7) return "#C17A21";
  return "#8F2D3A";
}

function getCenter(feature: (typeof ZONES_GEOJSON.features)[number]) {
  const coordinates = feature.geometry.coordinates[0];
  const latitudes = coordinates.map(([, lat]) => lat);
  const longitudes = coordinates.map(([lng]) => lng);

  return {
    lat: (Math.min(...latitudes) + Math.max(...latitudes)) / 2,
    lng: (Math.min(...longitudes) + Math.max(...longitudes)) / 2,
    latSpan: Math.max(...latitudes) - Math.min(...latitudes),
    lngSpan: Math.max(...longitudes) - Math.min(...longitudes),
  };
}

function updateHeatmap(
  map: LeafletMap,
  svg: SVGSVGElement,
  visibleLevels: ReturnType<typeof useMapState>["zones"]
) {
  const size = map.getSize();
  svg.setAttribute("width", `${size.x}`);
  svg.setAttribute("height", `${size.y}`);
  svg.setAttribute("viewBox", `0 0 ${size.x} ${size.y}`);

  svg.replaceChildren();
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  svg.appendChild(defs);

  ZONES_GEOJSON.features
    .filter((feature) => visibleLevels[feature.properties.level])
    .forEach((feature, index) => {
    const score = ZONE_RISK_SCORES[feature.properties.name];
    if (score === undefined) return;

    const center = getCenter(feature);
    const point = map.latLngToContainerPoint([center.lat, center.lng]);
    const edgePoint = map.latLngToContainerPoint([
      center.lat + center.latSpan / 2,
      center.lng + center.lngSpan / 2,
    ]);
    const rx = Math.max(34, Math.abs(edgePoint.x - point.x) * 1.7);
    const ry = Math.max(28, Math.abs(edgePoint.y - point.y) * 1.7);
    const color = getColor(score);
    const gradientId = `risk-gradient-${index}`;
    const gradient = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "radialGradient"
    );
    gradient.id = gradientId;
    gradient.innerHTML = `
      <stop offset="0%" stop-color="${color}" stop-opacity="0.5" />
      <stop offset="58%" stop-color="${color}" stop-opacity="0.22" />
      <stop offset="100%" stop-color="${color}" stop-opacity="0" />
    `;
    defs.appendChild(gradient);

    const ellipse = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "ellipse"
    );
    ellipse.setAttribute("cx", `${point.x}`);
    ellipse.setAttribute("cy", `${point.y}`);
    ellipse.setAttribute("rx", `${rx}`);
    ellipse.setAttribute("ry", `${ry}`);
    ellipse.setAttribute("fill", `url(#${gradientId})`);
    svg.appendChild(ellipse);
    });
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
