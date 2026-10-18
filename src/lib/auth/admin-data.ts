import { POI_DATA } from "@/data/poi";
import { createAdminClient } from "@/lib/supabase/admin";
import { UserRole } from "@/types";

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole | null;
  createdAt: string;
  isSuspended: boolean;
  verificationStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
}

export interface AdminDashboardData {
  users: AdminUserRow[];
  totalUsers: number;
  roleCounts: Record<UserRole, number>;
  activePois: number;
  recentAlerts: number;
  page: number;
  pageCount: number;
  query: string;
}

const PAGE_SIZE = 10;

export async function getAdminDashboardData(query = "", requestedPage = 1): Promise<AdminDashboardData> {
  const admin = createAdminClient();
  const [{ data: usersData, error: usersError }, { data: authData, error: authError }] = await Promise.all([
    admin.from("users").select("id, role, is_suspended, created_at, tutor_profiles(background_check_status)").order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
  ]);
  if (usersError || authError) throw new Error("No se pudieron cargar los datos administrativos.");

  const authUsers = authData.users;
  const emailById = new Map(authUsers.map((user) => [user.id, { email: user.email ?? "", name: typeof user.user_metadata?.name === "string" ? user.user_metadata.name : typeof user.user_metadata?.username === "string" ? user.user_metadata.username : "Sin nombre" }]));
  const rows: AdminUserRow[] = (usersData ?? []).map((row) => {
    const auth = emailById.get(row.id);
    const tutorProfile = Array.isArray(row.tutor_profiles) ? row.tutor_profiles[0] : null;
    const verificationStatus = tutorProfile?.background_check_status;
    return { id: row.id, name: auth?.name ?? "Sin nombre", email: auth?.email ?? "Sin correo", role: parseRole(row.role), createdAt: row.created_at, isSuspended: row.is_suspended === true, verificationStatus: verificationStatus === "APPROVED" || verificationStatus === "REJECTED" || verificationStatus === "PENDING" ? verificationStatus : null };
  });
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery ? rows.filter((row) => `${row.name} ${row.email} ${row.role ?? ""}`.toLowerCase().includes(normalizedQuery)) : rows;
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pageCount);
  const roleCounts = { [UserRole.ADMIN]: 0, [UserRole.TUTOR]: 0, [UserRole.STUDENT]: 0, [UserRole.PARENT]: 0, [UserRole.ASSISTED]: 0 };
  rows.forEach((row) => { if (row.role) roleCounts[row.role] += 1; });

  return { users: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), totalUsers: rows.length, roleCounts, activePois: POI_DATA.length, recentAlerts: 0, page, pageCount, query };
}

function parseRole(role: unknown): UserRole | null {
  return role === UserRole.ADMIN || role === UserRole.TUTOR || role === UserRole.STUDENT || role === UserRole.PARENT || role === UserRole.ASSISTED ? role : null;
}
