"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  confirmDependentForSession,
  generateDependentLinkCodeForSession,
  redeemDependentLinkCodeForSession,
  registerDependentForSession,
  updateDependentForSession,
  type DependentFormValues,
  type DependentLinkCodeData,
  type DependentMutationData,
  type DependentOperationResult,
  type DependentSupabaseClient,
} from "@/lib/dependents";

function isServerSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export async function createDependentAction(
  input: DependentFormValues
): Promise<DependentOperationResult<DependentMutationData>> {
  if (!isServerSupabaseConfigured()) {
    return {
      data: null,
      error: "La conexión con Supabase no está configurada en este entorno.",
    };
  }

  const supabase = createServerSupabase() as unknown as DependentSupabaseClient;
  const result = await registerDependentForSession(supabase, input);
  if (!result.error) {
    revalidatePath("/parent/manage");
  }
  return result;
}

export async function updateDependentAction(
  dependentId: string,
  input: DependentFormValues
): Promise<DependentOperationResult<DependentMutationData>> {
  if (!isServerSupabaseConfigured()) {
    return {
      data: null,
      error: "La conexión con Supabase no está configurada en este entorno.",
    };
  }

  const supabase = createServerSupabase() as unknown as DependentSupabaseClient;
  const result = await updateDependentForSession(supabase, dependentId, input);
  if (!result.error) {
    revalidatePath("/parent/manage");
  }
  return result;
}

export async function generateDependentLinkCodeAction(): Promise<
  DependentOperationResult<DependentLinkCodeData>
> {
  if (!isServerSupabaseConfigured()) {
    return {
      data: null,
      error: "La conexión con Supabase no está configurada en este entorno.",
    };
  }

  const supabase = createServerSupabase() as unknown as DependentSupabaseClient;
  return generateDependentLinkCodeForSession(supabase, 20);
}

export async function redeemDependentLinkCodeAction(
  code: string,
  relationship: string
): Promise<DependentOperationResult<DependentMutationData>> {
  if (!isServerSupabaseConfigured()) {
    return {
      data: null,
      error: "La conexión con Supabase no está configurada en este entorno.",
    };
  }

  const supabase = createServerSupabase() as unknown as DependentSupabaseClient;
  const result = await redeemDependentLinkCodeForSession(supabase, code, relationship);
  if (!result.error) {
    revalidatePath("/parent/manage");
  }
  return result;
}

export async function confirmDependentProfileAction(
  dependentId: string
): Promise<DependentOperationResult<DependentMutationData>> {
  if (!isServerSupabaseConfigured()) {
    return {
      data: null,
      error: "La conexión con Supabase no está configurada en este entorno.",
    };
  }

  const supabase = createServerSupabase() as unknown as DependentSupabaseClient;
  const result = await confirmDependentForSession(supabase, dependentId);
  if (!result.error) {
    revalidatePath("/parent/manage");
  }
  return result;
}
