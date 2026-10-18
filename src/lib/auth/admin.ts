import { UserRole } from "@/types";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function requireAdmin() {
  const sessionClient = createServerSupabase();
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) throw new Error("No autorizado.");

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== UserRole.ADMIN) throw new Error("No autorizado.");
  return { adminClient, adminUserId: user.id };
}