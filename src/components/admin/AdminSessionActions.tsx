"use client";

import { LogOut, Map } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

export default function AdminSessionActions() {
  const { signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    window.location.assign("/");
  }

  return (
    <div className="space-y-2 border-t border-brand-border pt-4">
      <Link href="/?view=map" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-500 transition hover:bg-brand-card hover:text-white">
        <Map size={16} />
        Volver al mapa
      </Link>
      <button type="button" onClick={() => void handleSignOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-500 transition hover:bg-accent-red/10 hover:text-accent-red">
        <LogOut size={16} />
        Cerrar sesión
      </button>
    </div>
  );
}
