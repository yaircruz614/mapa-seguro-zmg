"use client";

import { useEffect, useState } from "react";
import { CircleMarker, Popup, useMap } from "react-leaflet";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { clampToMapBounds } from "@/constants/map";

type SharedLocation = {
  last_latitude: number | null;
  last_longitude: number | null;
  last_accuracy: number | null;
  last_updated_at: string | null;
};

export default function GuardianLocationMarker() {
  const map = useMap();
  const searchParams = useSearchParams();
  const locationShareId = searchParams.get("locationShareId");
  const [location, setLocation] = useState<SharedLocation | null>(null);

  useEffect(() => {
    let active = true;
    if (!locationShareId) {
      setLocation(null);
      return () => { active = false; };
    }

    async function loadLocation() {
      const { data } = await createClient()
        .from("location_shares")
        .select("last_latitude, last_longitude, last_accuracy, last_updated_at")
        .eq("id", locationShareId)
        .eq("status", "ACTIVE")
        .eq("is_enabled", true)
        .maybeSingle();
      if (active) setLocation(data as SharedLocation | null);
    }
    void loadLocation();
    return () => { active = false; };
  }, [locationShareId]);

  useEffect(() => {
    if (!location?.last_latitude || !location.last_longitude) return;
    map.flyTo(clampToMapBounds([location.last_latitude, location.last_longitude]), 16, { duration: 1 });
  }, [location, map]);

  if (!location?.last_latitude || !location.last_longitude) return null;
  const position: [number, number] = [location.last_latitude, location.last_longitude];
  return <CircleMarker center={position} radius={10} pathOptions={{ color: "#34d399", fillColor: "#34d399", fillOpacity: 0.8 }}>
    <Popup>
      <strong>Ubicación autorizada</strong>
      <br />
      Última actualización: {location.last_updated_at ? new Date(location.last_updated_at).toLocaleString("es-MX") : "No disponible"}
      {location.last_accuracy ? <><br />Precisión aproximada: {Math.round(location.last_accuracy)} m</> : null}
    </Popup>
  </CircleMarker>;
}
