// ══════════════════════════════════════════════
//  src/components/sidebar/Sidebar.tsx — Barra lateral completa
// ══════════════════════════════════════════════

"use client";

import ZoneLegend from "@/components/filters/ZoneLegend";
import POIFilters from "@/components/filters/POIFilters";
import RoutePlanner from "@/components/filters/RoutePlanner";
import SecurityDataStatus from "@/components/filters/SecurityDataStatus";
import StatsGrid from "@/components/stats/StatsGrid";
import SectionTitle from "@/components/ui/SectionTitle";
import LiveDot from "@/components/ui/LiveDot";
import { LayoutDashboard, LogOut, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { UserRole } from "@/types";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { user, role, isGuest, signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    window.location.assign("/");
  }
  return (
    <aside
      className={`
        w-[340px] min-w-[340px] bg-brand-panel border-r border-brand-border
        flex flex-col overflow-y-auto z-[1000] transition-transform duration-300
        max-md:fixed max-md:top-0 max-md:left-0 max-md:h-full max-md:w-[85vw] max-md:min-w-0 max-md:max-w-[340px] max-md:z-[1100]
        ${isOpen ? "max-md:translate-x-0" : "max-md:-translate-x-full"}
      `}
    >
      {/* Brand */}
      <div className="px-5 pt-5 pb-4 border-b border-brand-border safe-top">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 font-display text-xl font-bold tracking-tight">
            <LiveDot />
            Mapa Seguro ZMG
          </div>
          {/* Botón cerrar solo en móvil */}
          <button
            onClick={onClose}
            className="md:hidden w-9 h-9 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-brand-hover transition-colors active:scale-95"
            aria-label="Cerrar menú"
          >
            <X size={20} />
          </button>
        </div>
        <div className="text-[11px] text-gray-400 mt-1 tracking-[2px] uppercase">
          Zona Metropolitana de Guadalajara
        </div>
        <div className="mt-4 flex items-center justify-between rounded-lg border border-brand-border bg-brand-dark/40 px-3 py-2 text-xs">
          <span className="truncate text-gray-400">{isGuest ? "Modo invitado" : user?.email ?? "Usuario"}</span>
          <button onClick={() => void handleSignOut()} className="ml-2 flex shrink-0 items-center gap-1 text-gray-400 hover:text-white" aria-label="Cerrar sesión">
            <LogOut size={14} /> Salir
          </button>
        </div>
      </div>

      {/* Zones */}
      <SectionTitle>Zonas de Seguridad</SectionTitle>
      <ZoneLegend />
      <SecurityDataStatus />

      {/* POI Filters */}
      <SectionTitle>Puntos de Interés</SectionTitle>
      <POIFilters />

      {/* Routing */}
      <SectionTitle>Navegación</SectionTitle>
      <RoutePlanner />

      {/* Stats */}
      <SectionTitle>Resumen</SectionTitle>
      <StatsGrid />

      {role === UserRole.ADMIN && (
        <div className="px-5 pb-5 pt-2">
          <Link
            href="/admin/dashboard"
            onClick={onClose}
            className="flex w-full items-center justify-center rounded-lg border border-accent-green/40 bg-accent-green/10 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/20"
          >
            Regresar al panel de control
          </Link>
        </div>
      )}

      {(role === UserRole.PARENT || role === UserRole.TUTOR) && (
        <div className="px-5 pb-5 pt-2">
          <Link
            href="/parent/manage"
            onClick={onClose}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-accent-green/40 bg-accent-green/10 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/20"
          >
            <LayoutDashboard size={16} />
            Consola del responsable
          </Link>
        </div>
      )}

      {role === UserRole.STUDENT && (
        <div className="px-5 pb-5 pt-2">
          <Link
            href="/student/explore"
            onClick={onClose}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-accent-green/40 bg-accent-green/10 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/20"
          >
            <LayoutDashboard size={16} />
            Regresar a mi perfil
          </Link>
        </div>
      )}

      {role === UserRole.ASSISTED && (
        <div className="px-5 pb-5 pt-2">
          <Link
            href="/assisted/profile"
            onClick={onClose}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-accent-green/40 bg-accent-green/10 px-3 py-2 text-sm font-semibold text-accent-green transition hover:bg-accent-green/20"
          >
            <LayoutDashboard size={16} />
            Regresar a mi perfil
          </Link>
        </div>
      )}

      {/* Safe area bottom spacer en móvil */}
      <div className="md:hidden safe-bottom" />
    </aside>
  );
}
