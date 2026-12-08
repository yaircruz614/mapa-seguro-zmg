"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, MapPin, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getGuardianDestinationStatusLabel,
  getGuardianDestinationTransition,
  isGuardianDestinationExpired,
  type GuardianDestinationStatus,
} from "@/lib/guardian-destinations";

interface GuardianDestination {
  id: string;
  destination_name: string;
  latitude: number;
  longitude: number;
  message: string | null;
  status: GuardianDestinationStatus;
  sent_at: string;
  expires_at: string;
}

const destinationColumns =
  "id, destination_name, latitude, longitude, message, status, sent_at, expires_at";

export default function GuardianDestinationsPanel({
  dependentId,
}: {
  dependentId: string;
}) {
  const [destinations, setDestinations] = useState<GuardianDestination[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dependentId) {
      setDestinations([]);
      setIsLoading(false);
      return;
    }
    let active = true;

    async function loadDestinations() {
      setIsLoading(true);
      setError(null);
      const { data, error: loadError } = await createClient()
        .from("guardian_destinations")
        .select(destinationColumns)
        .eq("dependent_id", dependentId)
        .order("sent_at", { ascending: false })
        .limit(10);

      if (!active) return;
      if (loadError) {
        setError("No se pudieron cargar las instrucciones de destino.");
      } else {
        setDestinations((data ?? []) as GuardianDestination[]);
      }
      setIsLoading(false);
    }

    void loadDestinations();
    return () => {
      active = false;
    };
  }, [dependentId, refreshKey]);

  useEffect(() => {
    if (!dependentId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`dependent-destinations-${dependentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "guardian_destinations",
          filter: `dependent_id=eq.${dependentId}`,
        },
        () => {
          setRefreshKey((current) => current + 1);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [dependentId]);

  async function updateDestination(destination: GuardianDestination) {
    const transition = getGuardianDestinationTransition(destination.status);
    if (!transition || updatingId) return;

    if (isGuardianDestinationExpired(destination.expires_at)) {
      setError("Esta instrucción venció y ya no se puede actualizar.");
      setRefreshKey((current) => current + 1);
      return;
    }

    setUpdatingId(destination.id);
    setMessage(null);
    setError(null);

    const updatedAt = new Date().toISOString();
    const { data, error: updateError } = await createClient()
      .from("guardian_destinations")
      .update({
        status: transition.status,
        [transition.timestamp]: updatedAt,
      })
      .eq("id", destination.id)
      .eq("dependent_id", dependentId)
      .eq("status", destination.status)
      .gt("expires_at", updatedAt)
      .select(destinationColumns)
      .maybeSingle();

    setUpdatingId(null);
    if (updateError) {
      setError("No se pudo actualizar el destino. Inténtalo nuevamente.");
      return;
    }
    if (!data) {
      setError("El destino cambió o venció. Actualizamos la lista para mostrar su estado actual.");
      setRefreshKey((current) => current + 1);
      return;
    }

    const updatedDestination = data as GuardianDestination;
    setDestinations((current) =>
      current.map((item) =>
        item.id === updatedDestination.id ? updatedDestination : item
      )
    );
    setMessage(
      transition.status === "ARRIVED"
        ? "La llegada quedó registrada."
        : transition.status === "ACCEPTED"
          ? "Aceptaste el destino."
          : "El recorrido quedó marcado como iniciado."
    );
  }

  return (
    <section
      aria-labelledby="guardian-destinations-title"
      className="rounded-2xl border border-brand-border bg-brand-panel p-5 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="guardian-destinations-title"
            className="font-display text-2xl text-white"
          >
            Destinos indicados por tu responsable
          </h2>
          <p className="mt-1 text-sm leading-6 text-gray-400">
            Aquí puedes revisar las instrucciones, aceptar el destino y marcar
            cuando hayas llegado.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((current) => current + 1)}
          disabled={isLoading}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-border px-3 py-2 text-sm font-medium text-gray-300 hover:bg-brand-card hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={15} />
          Actualizar
        </button>
      </div>

      {(message || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-4 rounded-lg border px-3 py-2 text-sm ${
            error
              ? "border-accent-red/30 bg-accent-red/10 text-accent-red"
              : "border-accent-green/30 bg-accent-green/10 text-accent-green"
          }`}
        >
          {error ?? message}
        </p>
      )}

      {isLoading ? (
        <p className="mt-5 text-sm text-gray-600">Cargando destinos...</p>
      ) : destinations.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-4 text-sm text-gray-600">
          Todavía no tienes destinos indicados por tu responsable.
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {destinations.map((destination) => {
            const expired = isGuardianDestinationExpired(destination.expires_at);
            const transition = expired
              ? null
              : getGuardianDestinationTransition(destination.status);
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${destination.latitude},${destination.longitude}`;

            return (
              <li
                key={destination.id}
                className="rounded-xl border border-brand-border bg-brand-dark/40 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-base font-semibold text-white">
                      <MapPin size={17} className="shrink-0 text-accent-green" />
                      {destination.destination_name}
                    </p>
                    {destination.message && (
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-5 text-gray-400">
                        {destination.message}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-gray-600">
                      Enviado {new Date(destination.sent_at).toLocaleString("es-MX")}
                      {" · "}
                      {getGuardianDestinationStatusLabel(
                        destination.status,
                        expired
                      )}
                    </p>
                  </div>
                  {transition && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-accent-blue/50 px-3 py-2 text-sm font-semibold text-accent-blue hover:bg-accent-blue/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-blue"
                    >
                      <ExternalLink size={15} />
                      Abrir indicaciones
                    </a>
                  )}
                </div>

                {transition && (
                  <div className="mt-4 border-t border-brand-border pt-3">
                    <button
                      type="button"
                      disabled={updatingId !== null}
                      onClick={() => void updateDestination(destination)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-brand-dark hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-green disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Check size={16} />
                      {updatingId === destination.id
                        ? "Guardando..."
                        : transition.actionLabel}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
