"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, MapPin, ShieldAlert, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getSafetyAlertStatusLabel,
  getSafetyAlertTypeLabel,
  loadSafetyAlertsForSession,
  triggerSafetyAlertForSession,
  updateSafetyAlertStatusForSession,
  type SafetyAlertRecord,
  type SafetyAlertSupabaseClient,
  type SafetyAlertType,
} from "@/lib/safety-alerts";

function getOneTimePosition(): Promise<{
  latitude: number;
  longitude: number;
  accuracy: number | null;
} | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Number.isFinite(position.coords.accuracy)
            ? position.coords.accuracy
            : null,
        });
      },
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 15000 }
    );
  });
}

export default function SafetyAlertButtonPanel({
  userId,
  hasActiveResponsible,
}: {
  userId: string;
  hasActiveResponsible: boolean;
}) {
  const [alerts, setAlerts] = useState<SafetyAlertRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [alertType, setAlertType] = useState<SafetyAlertType>("SOS");
  const [note, setNote] = useState("");
  const [attachLocation, setAttachLocation] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    let active = true;

    async function loadAlerts() {
      const supabase = createClient() as unknown as SafetyAlertSupabaseClient;
      const result = await loadSafetyAlertsForSession(supabase, {
        dependentId: userId,
        limit: 5,
      });
      if (!active) return;
      if (result.data) {
        setAlerts(result.data);
      }
      setIsLoading(false);
    }

    void loadAlerts();
    return () => {
      active = false;
    };
  }, [userId, refreshKey]);

  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`dependent-safety-alerts-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "safety_alerts",
          filter: `dependent_id=eq.${userId}`,
        },
        () => {
          setRefreshKey((current) => current + 1);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  async function handleConfirmSend() {
    if (isSending || !userId) return;
    setIsSending(true);
    setError(null);
    setFeedback(null);

    let coords: { latitude: number; longitude: number; accuracy: number | null } | null =
      null;
    let locationSkippedNotice = false;

    if (attachLocation) {
      coords = await getOneTimePosition();
      if (!coords) {
        locationSkippedNotice = true;
      }
    }

    const supabase = createClient() as unknown as SafetyAlertSupabaseClient;
    const result = await triggerSafetyAlertForSession(supabase, {
      alertType,
      message: note,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      accuracy: coords?.accuracy ?? null,
    });

    setIsSending(false);
    if (result.error || !result.data) {
      setError(result.error ?? "No se pudo enviar la alerta.");
      return;
    }

    setIsConfirmOpen(false);
    setNote("");
    setAttachLocation(false);
    setRefreshKey((current) => current + 1);
    setFeedback(
      locationSkippedNotice
        ? "Tu alerta fue enviada a tu persona responsable (sin coordenadas porque el dispositivo no permitió leer tu ubicación)."
        : "Tu alerta fue enviada en tiempo real a tu persona responsable."
    );
  }

  async function handleMarkSafe(alertId: string) {
    if (resolvingId) return;
    setResolvingId(alertId);
    setError(null);
    setFeedback(null);

    const supabase = createClient() as unknown as SafetyAlertSupabaseClient;
    const result = await updateSafetyAlertStatusForSession(
      supabase,
      alertId,
      "RESOLVED"
    );

    setResolvingId(null);
    if (result.error) {
      setError(result.error);
      return;
    }

    setRefreshKey((current) => current + 1);
    setFeedback("Marcaste la alerta como resuelta.");
  }

  const openAlerts = alerts.filter(
    (item) => item.status === "ACTIVE" || item.status === "ACKNOWLEDGED"
  );

  return (
    <section
      aria-labelledby="safety-sos-title"
      className="mt-6 rounded-2xl border border-accent-red/40 bg-brand-panel p-5 sm:p-8"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 shrink-0 text-accent-red" size={22} />
          <div>
            <h2 id="safety-sos-title" className="font-display text-2xl text-white">
              Botón de ayuda rápida (SOS)
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-400">
              Si necesitas apoyo urgente o te desorientaste, envía una alerta directa a tu persona responsable vinculada. No activa el rastreo continuo de ubicación.
            </p>
          </div>
        </div>

        {!isConfirmOpen && (
          <button
            type="button"
            disabled={!hasActiveResponsible || isSending}
            onClick={() => {
              setError(null);
              setFeedback(null);
              setIsConfirmOpen(true);
            }}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent-red px-5 py-3 text-sm font-semibold text-[#FFFFFF] shadow-sm transition hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-red disabled:cursor-not-allowed disabled:opacity-45"
          >
            <AlertTriangle size={17} />
            Pedir ayuda (SOS)
          </button>
        )}
      </div>

      {!hasActiveResponsible && (
        <p className="mt-4 rounded-xl border border-accent-yellow/30 bg-accent-yellow/10 px-4 py-3 text-xs leading-5 text-gray-300">
          Para activar el botón SOS, primero vincula tu cuenta con tu padre, madre o tutor responsable mediante tu código temporal.
        </p>
      )}

      {(feedback || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            error
              ? "border-accent-red/30 bg-accent-red/10 text-accent-red"
              : "border-accent-green/30 bg-accent-green/10 text-accent-green"
          }`}
        >
          {error ?? feedback}
        </p>
      )}

      {isConfirmOpen && hasActiveResponsible && (
        <div className="mt-5 rounded-xl border border-accent-red/40 bg-brand-dark/50 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-white">
                Confirma el envío de tu solicitud de ayuda
              </p>
              <p className="mt-1 text-xs leading-5 text-gray-400">
                Este paso evita alertas por toques accidentales. Tu responsable recibirá el aviso al instante.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsConfirmOpen(false)}
              disabled={isSending}
              aria-label="Cancelar envío de alerta"
              className="rounded-lg border border-brand-border p-1.5 text-gray-400 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setAlertType("SOS")}
              aria-pressed={alertType === "SOS"}
              className={`min-h-11 rounded-lg border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                alertType === "SOS"
                  ? "border-accent-red bg-accent-red/15 text-accent-red"
                  : "border-brand-border bg-brand-panel text-gray-300"
              }`}
            >
              Alerta SOS urgente
              <span className="mt-0.5 block font-normal text-gray-400">
                Necesito atención inmediata de mi responsable
              </span>
            </button>
            <button
              type="button"
              onClick={() => setAlertType("HELP_REQUEST")}
              aria-pressed={alertType === "HELP_REQUEST"}
              className={`min-h-11 rounded-lg border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                alertType === "HELP_REQUEST"
                  ? "border-accent-blue bg-accent-blue/15 text-accent-blue"
                  : "border-brand-border bg-brand-panel text-gray-300"
              }`}
            >
              Solicitud de apoyo
              <span className="mt-0.5 block font-normal text-gray-400">
                Me desorienté o necesito que se comuniquen conmigo
              </span>
            </button>
          </div>

          <label className="mt-4 block text-xs text-gray-300">
            <span className="mb-1.5 block font-medium">
              Nota breve opcional (máx. 300 caracteres)
            </span>
            <textarea
              rows={2}
              maxLength={300}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ej. Estoy frente a la farmacia / Necesito que me llamen"
              className="w-full rounded-lg border border-brand-border bg-brand-panel px-3 py-2 text-sm text-white outline-none focus:border-accent-red"
            />
          </label>

          <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-brand-border bg-brand-panel px-3 py-2 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={attachLocation}
              onChange={(event) => setAttachLocation(event.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>
              Adjuntar mi ubicación actual únicamente en esta alerta (opcional)
            </span>
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isSending}
              onClick={() => void handleConfirmSend()}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent-red px-4 py-2.5 text-sm font-semibold text-[#FFFFFF] transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <AlertTriangle size={16} />
              {isSending ? "Enviando alerta..." : "Confirmar y enviar alerta"}
            </button>
            <button
              type="button"
              disabled={isSending}
              onClick={() => setIsConfirmOpen(false)}
              className="inline-flex min-h-11 items-center rounded-lg border border-brand-border bg-brand-panel px-4 py-2.5 text-sm font-medium text-gray-300 hover:text-white disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {!isLoading && openAlerts.length > 0 && (
        <div className="mt-5 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
            Estado en tiempo real de tu alerta
          </p>
          {openAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-xl border p-4 ${
                alert.status === "ACKNOWLEDGED"
                  ? "border-accent-green/40 bg-accent-green/10"
                  : "border-accent-red/40 bg-accent-red/10"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {getSafetyAlertTypeLabel(alert.alertType)} ·{" "}
                    <span
                      className={
                        alert.status === "ACKNOWLEDGED"
                          ? "text-accent-green"
                          : "text-accent-red"
                      }
                    >
                      {getSafetyAlertStatusLabel(alert.status)}
                    </span>
                  </p>
                  {alert.message && (
                    <p className="mt-1 text-sm text-gray-300">{alert.message}</p>
                  )}
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-gray-400">
                    <span>
                      Enviada {new Date(alert.createdAt).toLocaleString("es-MX")}
                    </span>
                    {alert.latitude !== null && alert.longitude !== null && (
                      <span className="inline-flex items-center gap-1 text-accent-blue">
                        <MapPin size={13} /> Ubicación puntual adjunta
                      </span>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={resolvingId !== null}
                  onClick={() => void handleMarkSafe(alert.id)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-accent-green/50 bg-brand-panel px-3.5 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:opacity-50"
                >
                  <CheckCircle2 size={15} />
                  {resolvingId === alert.id
                    ? "Cerrando..."
                    : "Ya estoy bien (cerrar alerta)"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
