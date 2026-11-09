import Link from "next/link";
import { redirect } from "next/navigation";
import { Database, LayoutDashboard, ShieldCheck, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import AdminSessionActions from "@/components/admin/AdminSessionActions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin();
  } catch {
    redirect("/");
  }

  return <div className="min-h-dvh bg-brand-dark text-gray-200"><aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-brand-border bg-brand-panel p-5 lg:block"><div className="flex items-center gap-2 font-display text-xl font-bold text-white"><span className="h-2.5 w-2.5 rounded-full bg-accent-green shadow-[0_0_12px_rgba(57,116,95,0.25)]" /> Mapa Seguro ZMG</div><p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-gray-500">Centro de comando</p><nav className="mt-10 space-y-2"><AdminNavItem href="/admin/dashboard" icon={<LayoutDashboard size={17} />} label="Resumen" /><AdminNavItem href="/admin/dashboard#users" icon={<Users size={17} />} label="Usuarios" /><AdminNavItem href="/admin/dashboard#security" icon={<ShieldCheck size={17} />} label="Seguridad" /><AdminNavItem href="/admin/dashboard#data" icon={<Database size={17} />} label="Datos del mapa" /></nav><div className="absolute bottom-6 left-5 right-5"><AdminSessionActions /></div></aside><main className="min-h-dvh overflow-y-auto lg:pl-64"><div className="border-b border-brand-border bg-brand-panel px-5 py-3 lg:hidden"><AdminSessionActions /></div>{children}</main></div>;
}

function AdminNavItem({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return <Link href={href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-gray-400 transition hover:bg-brand-card hover:text-white">{icon}{label}</Link>;
}
