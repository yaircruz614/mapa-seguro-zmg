"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, PauseCircle, PlayCircle, ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type LocationShare = {
  id: string;
  responsible_id: string;
  status: string;
  is_enabled: boolean;
  sharing_mode: string;
  last_latitude: number | null;
  last_longitude: number | null;
  last_accuracy: number | null;
  last_updated_at: string | null;
  device_permission_status: string;
};

const MIN_UPDATE_INTERVAL_MS = 60_000;
const MIN_DISTANCE_METERS = 50;

export default function LocationSharingPanel({ userId }: { userId: string }) {
  const [shares, setShares] = useState<LocationShare[]>([]);
  const sharesRef = useRef<LocationShare[]>([]);
  const lastPublishedRef = useRef<{ at: number; latitude: number; longitude: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function updateShares(nextShares: LocationShare[]) {
    sharesRef.current = nextShares;
    setShares(nextShares);
  }

  useEffect(() => {
    let active = true;
    async function loadShares() {
      const { data, error: loadError } = await createClient()
        .from("location_shares")
        .select("id, responsible_id, status, is_enabled, sharing_mode, last_latitude, last_longitude, last_accuracy, last_updated_at, device_permission_status")
        .eq("dependent_id", userId)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (loadError) {
        setError("No se pudieron consultar tus permisos de ubicación.");
      } else {
        updateShares((data ?? []) as LocationShare[]);
      }
      setIsLoading(false);
    }
    void loadShares();
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(`location-share-dependent-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "location_shares", filter: `dependent_id=eq.${userId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          updateShares(sharesRef.current.filter((share) => share.id !== String(payload.old?.id ?? "")));
          return;
        }
        const next = payload.new as LocationShare;
        if (!next?.id) return;
        const current = sharesRef.current;
        updateShares(current.some((share) => share.id === next.id) ? current.map((share) => share.id === next.id ? next : share) : [next, ...current]);
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setError("La actualización automática se desconectó. Recarga para consultar el estado más reciente.");
      });
    return () => { void supabase.removeChannel(channel); };
  }, [userId]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const activeShares = sharesRef.current.filter((share) => share.status === "ACTIVE" && share.is_enabled);
        if (!activeShares.length) return;
        const now = Date.now();
        const previous = lastPublishedRef.current;
        if (previous && now - previous.at < MIN_UPDATE_INTERVAL_MS && distanceInMeters(previous.latitude, previous.longitude, position.coords.latitude, position.coords.longitude) < MIN_DISTANCE_METERS) return;
        lastPublishedRef.current = { at: now, latitude: position.coords.latitude, longitude: position.coords.longitude };
        void Promise.all(activeShares.map(async (share) => {
          const { error: publishError } = await createClient().rpc("publish_location", {
            requested_share_id: share.id,
            requested_latitude: position.coords.latitude,
            requested_longitude: position.coords.longitude,
            requested_accuracy: position.coords.accuracy,
          });
          if (publishError) throw publishError;
          return share.id;
        })).then((updatedIds) => {
          const updatedAt = new Date().toISOString();
          updateShares(sharesRef.current.map((share) => updatedIds.includes(share.id) ? {
            ...share,
            last_latitude: position.coords.latitude,
            last_longitude: position.coords.longitude,
            last_accuracy: position.coords.accuracy,
            last_updated_at: updatedAt,
            device_permission_status: "GRANTED",
          } : share));
        }).catch(() => setError("No se pudo actualizar tu ubicación. Revisa el permiso del dispositivo y tu conexión."));
      },
      () => setError("No se pudo obtener tu ubicación. Revisa que el GPS y el permiso del dispositivo estén activos."),
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [userId]);

  async function setConsent(share: LocationShare, enabled: boolean) {
    setIsSaving(share.id);
    setMessage(null);
    setError(null);
    if (enabled && !navigator.geolocation) {
      setIsSaving(null);
      setError("Este dispositivo no permite compartir ubicación desde el navegador.");
      return;
    }
    if (enabled) {
      const permissionGranted = await new Promise<boolean>((resolve) => {
        navigator.geolocation.getCurrentPosition(() => resolve(true), () => resolve(false), { enableHighAccuracy: false, maximumAge: 30_000, timeout: 15_000 });
      });
      if (!permissionGranted) {
        setIsSaving(null);
        setError("No se pudo activar la ubicación. Autoriza el acceso al GPS en tu navegador.");
        return;
      }
    }
    const { error: consentError } = await createClient().rpc("set_location_consent", {
      requested_share_id: share.id,
      should_enable: enabled,
      requested_device_status: enabled ? "GRANTED" : "UNKNOWN",
    });
    setIsSaving(null);
    if (consentError) {
      setError("No se pudo cambiar este permiso de ubicación. Puede haber sido revocado por tu responsable.");
      return;
    }
    updateShares(sharesRef.current.map((item) => item.id === share.id ? { ...item, status: enabled ? "ACTIVE" : "PAUSED", is_enabled: enabled, device_permission_status: enabled ? "GRANTED" : "UNKNOWN" } : item));
    setMessage(enabled ? "La ubicación se está compartiendo con el responsable autorizado." : "La ubicación quedó pausada.");
  }

  if (isLoading) return <p className="mt-4 text-sm text-gray-500">Consultando permisos de ubicación...</p>;
  if (!shares.length) return <EmptyLocation />;

  return <div className="mt-5 space-y-3">
    {(message || error) && <p role={error ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-xs ${error ? "border-accent-red/30 bg-accent-red/10 text-accent-red" : "border-accent-green/30 bg-accent-green/10 text-accent-green"}`}>{error ?? message}</p>}
    {shares.map((share) => <ShareCard key={share.id} share={share} isSaving={isSaving === share.id} onConsent={(enabled) => void setConsent(share, enabled)} />)}
  </div>;
}

function ShareCard({ share, isSaving, onConsent }: { share: LocationShare; isSaving: boolean; onConsent: (enabled: boolean) => void }) {
  const lastUpdate = share.last_updated_at ? new Date(share.last_updated_at) : null;
  const ageInMinutes = lastUpdate ? Math.floor((Date.now() - lastUpdate.getTime()) / 60000) : null;
  const stale = ageInMinutes !== null && ageInMinutes > 5;
  const active = share.status === "ACTIVE" && share.is_enabled;
  const label = share.status === "PENDING" ? "Permiso pendiente" : share.status === "REVOKED" ? "Acceso revocado" : share.status === "PAUSED" ? "Ubicación pausada" : active ? "Ubicación compartida" : "Ubicación no disponible";
  return <div className="rounded-xl border border-brand-border bg-brand-dark/40 p-4">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex gap-3"><span className={active ? "text-accent-green" : "text-gray-500"}>{active ? <LocateFixed size={20} /> : <PauseCircle size={20} />}</span><div><p className="text-sm font-semibold text-white">{label}</p><p className="mt-1 text-xs leading-5 text-gray-400">Solo un responsable autorizado puede consultar esta ubicación.</p></div></div>
      {(share.status === "PENDING" || share.status === "PAUSED") && <button type="button" disabled={isSaving} onClick={() => onConsent(true)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:opacity-50"><PlayCircle size={15} /> {isSaving ? "Guardando..." : "Compartir ubicación"}</button>}
      {active && <button type="button" disabled={isSaving} onClick={() => onConsent(false)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-accent-green/50 px-3 py-2 text-xs font-semibold text-accent-green hover:bg-accent-green/10 disabled:opacity-50"><PauseCircle size={15} /> Pausar</button>}
    </div>
    <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2"><Info label="Estado" value={stale ? "Última ubicación desactualizada" : share.last_updated_at ? "Actualizada recientemente" : "Esperando ubicación"} /><Info label="Última actualización" value={lastUpdate ? lastUpdate.toLocaleString("es-MX") : "Aún no disponible"} /></div>
  </div>;
}

function EmptyLocation() {
  return <div className="mt-5 rounded-xl border border-dashed border-brand-border bg-brand-dark/40 p-4"><div className="flex gap-3"><ShieldAlert className="shrink-0 text-gray-500" size={18} /><div><p className="text-sm font-medium text-white">Ubicación no configurada</p><p className="mt-1 text-xs leading-5 text-gray-500">Un padre, madre o tutor legal debe solicitar y autorizar este permiso desde su consola.</p></div></div></div>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-brand-border px-3 py-2"><span className="block text-gray-500">{label}</span><span className="mt-1 block text-gray-200">{value}</span></div>;
}

function distanceInMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) {
  const earthRadius = 6_371_000;
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(latitudeB - latitudeA);
  const longitudeDelta = toRadians(longitudeB - longitudeA);
  const value = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(toRadians(latitudeA)) * Math.cos(toRadians(latitudeB)) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}
