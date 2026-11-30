"use client";

import { FILTER_CONFIG } from "@/constants/filters";
import { useMapState } from "@/contexts/MapContext";

function formatMinutes(value: number | null): string {
  if (value === null) return "--";
  return `${Math.round(value)} min`;
}

function formatDistance(value: number | null): string {
  if (value === null) return "--";
  return `${value.toFixed(2)} km`;
}

export default function RoutePlanner() {
  const {
    routeDestinationType,
    setRouteDestinationType,
    routeDestination,
    routeDistanceKm,
    routeDurationMin,
    routeCandidates,
    isRouting,
    routingError,
    buildRouteToNearestByType,
    clearRoute,
  } = useMapState();

  const topCandidates = routeCandidates.slice(0, 3);

  return (
    <div className="px-5 pb-3 pt-1.5 space-y-3">
      <div className="space-y-2">
        <label htmlFor="route-destination" className="text-[12px] font-medium text-[#54656B]">
          Tipo de destino
        </label>
        <select
          id="route-destination"
          value={routeDestinationType}
          onChange={(event) => setRouteDestinationType(event.target.value as typeof routeDestinationType)}
          className="w-full bg-brand-surface3 border border-brand-border rounded-lg px-3 py-2 text-sm font-medium text-[#263238] focus:outline-none focus:ring-2 focus:ring-accent-blue/60"
        >
          {FILTER_CONFIG.map((item) => (
            <option key={item.key} value={item.key} className="bg-[#FFFFFF] text-[#263238]">
              {item.icon} {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => {
            void buildRouteToNearestByType();
          }}
          className="px-3 py-2 rounded-lg text-sm font-semibold text-[#FFFFFF] bg-accent-blue hover:bg-accent-blue/90 transition-colors disabled:opacity-60"
          disabled={isRouting}
        >
          {isRouting ? "Calculando..." : "Ir al más cercano"}
        </button>

        <button
          onClick={clearRoute}
          className="px-3 py-2 rounded-lg text-sm font-semibold text-[#263238] bg-brand-dark border border-brand-border hover:bg-brand-hover transition-colors"
        >
          Limpiar ruta
        </button>
      </div>

      {routingError && (
        <div className="text-xs text-accent-red bg-accent-red/10 border border-accent-red/30 rounded-lg px-3 py-2">
          {routingError}
        </div>
      )}

      {routeDestination && (
        <div className="rounded-lg border border-brand-border bg-brand-dark/70 px-3 py-2.5 space-y-1.5">
          <div className="text-xs text-[#54656B]">Destino recomendado</div>
          <div className="text-sm font-semibold leading-snug text-[#263238]">{routeDestination.name}</div>
          <div className="text-xs text-[#54656B] flex items-center gap-2">
            <span>{formatDistance(routeDistanceKm)}</span>
            <span className="text-[#718087]">|</span>
            <span>{formatMinutes(routeDurationMin)}</span>
          </div>
        </div>
      )}

      {!!topCandidates.length && (
        <div className="rounded-lg border border-brand-border bg-brand-dark/60 px-3 py-2.5">
          <div className="text-xs text-[#54656B] mb-2">Estimaciones más rápidas</div>
          <div className="space-y-1.5">
            {topCandidates.map((candidate) => (
              <div key={candidate.poi.id} className="text-xs flex items-center justify-between gap-2">
                <span className="truncate text-[#263238] font-medium">{candidate.poi.name}</span>
                <span className="text-[#54656B] whitespace-nowrap">
                  {candidate.distanceKm.toFixed(1)} km · {Math.round(candidate.durationMin)} min
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
