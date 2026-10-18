"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin";

export async function setUserSuspended(userId: string, suspended: boolean) {
  const { adminClient, adminUserId } = await requireAdmin();
  if (!userId) return { error: "Usuario no válido.", success: null };
  if (userId === adminUserId) return { error: "No puedes suspender tu propia cuenta.", success: null };
  const { data: target, error: targetError } = await adminClient.from("users").select("id").eq("id", userId).maybeSingle();
  if (targetError || !target) return { error: "El usuario no existe.", success: null };
  const { error } = await adminClient.from("users").update({ is_suspended: suspended }).eq("id", userId);
  if (error) return { error: "No se pudo actualizar el estado de la cuenta.", success: null };
  const { error: authError } = await adminClient.auth.admin.updateUserById(userId, { ban_duration: suspended ? "876000h" : "none" });
  if (authError) {
    await adminClient.from("users").update({ is_suspended: !suspended }).eq("id", userId);
    return { error: "No se pudo sincronizar el estado de autenticación.", success: null };
  }
  revalidatePath("/admin/dashboard");
  return { error: null, success: suspended ? "Usuario suspendido." : "Usuario reactivado." };
}

export async function verifyTutor(userId: string, status: "APPROVED" | "REJECTED") {
  const { adminClient } = await requireAdmin();
  if (!userId) return { error: "Usuario no válido.", success: null };
  const { error } = await adminClient.from("tutor_profiles").update({ background_check_status: status }).eq("user_id", userId);
  if (error) return { error: "No se pudo actualizar la verificación del tutor.", success: null };
  revalidatePath("/admin/dashboard");
  return { error: null, success: status === "APPROVED" ? "Tutor aprobado." : "Tutor rechazado." };
}

export async function deleteUser(userId: string) {
  const { adminClient, adminUserId } = await requireAdmin();
  if (!userId) return { error: "Usuario no válido.", success: null };
  if (userId === adminUserId) return { error: "No puedes eliminar tu propia cuenta.", success: null };
  const { error } = await adminClient.auth.admin.deleteUser(userId);
  if (error) return { error: "No se pudo eliminar el usuario.", success: null };
  revalidatePath("/admin/dashboard");
  return { error: null, success: "Usuario eliminado." };
}
