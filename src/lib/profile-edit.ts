// ══════════════════════════════════════════════
//  src/lib/profile-edit.ts — Confirmación explícita para evitar ediciones accidentales
// ══════════════════════════════════════════════

export const PROFILE_SAVE_CONFIRM_WORD = "GUARDAR";

export function isProfileSaveConfirmed(value: string | null | undefined): boolean {
  return (value ?? "").trim().toUpperCase() === PROFILE_SAVE_CONFIRM_WORD;
}

export function getProfileSaveConfirmationError(): string {
  return `Escribe "${PROFILE_SAVE_CONFIRM_WORD}" para confirmar y guardar los cambios.`;
}
