"use client";

import { Check, LockKeyhole, Pencil, X } from "lucide-react";
import { isProfileSaveConfirmed, PROFILE_SAVE_CONFIRM_WORD } from "@/lib/profile-edit";

interface ProfileEditControlsProps {
  isEditing: boolean;
  isSaving: boolean;
  confirmWord: string;
  onConfirmWordChange: (value: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  saveLabel?: string;
  helperText?: string;
}

export default function ProfileEditControls({
  isEditing,
  isSaving,
  confirmWord,
  onConfirmWordChange,
  onStartEdit,
  onCancelEdit,
  saveLabel = "Guardar cambios",
  helperText,
}: ProfileEditControlsProps) {
  const confirmed = isProfileSaveConfirmed(confirmWord);

  if (!isEditing) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-brand-border bg-brand-dark/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-xs text-gray-400">
          <LockKeyhole className="mt-0.5 shrink-0 text-accent-green" size={16} />
          <p>
            Tus datos están protegidos en modo lectura para evitar cambios accidentales. Pulsa <strong className="text-white">Editar datos</strong> cuando necesites actualizarlos.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartEdit}
          className="inline-flex w-fit shrink-0 items-center justify-center gap-2 rounded-lg bg-accent-green px-4 py-2.5 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
        >
          <Pencil size={15} /> Editar datos
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-accent-green/35 bg-brand-dark/50 p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <label className="block flex-1 text-sm text-gray-300">
          <span className="mb-1.5 block font-medium text-white">
            Confirmación para guardar
          </span>
          <span className="mb-2 block text-xs text-gray-400">
            Escribe la palabra <strong className="font-mono text-accent-green">{PROFILE_SAVE_CONFIRM_WORD}</strong> para confirmar que deseas guardar los cambios.
          </span>
          <input
            type="text"
            value={confirmWord}
            onChange={(event) => onConfirmWordChange(event.target.value)}
            placeholder={PROFILE_SAVE_CONFIRM_WORD}
            autoComplete="off"
            spellCheck={false}
            disabled={isSaving}
            className="min-h-11 w-full max-w-xs rounded-lg border border-brand-border bg-brand-dark px-3 py-2 text-sm font-mono uppercase tracking-wider text-white outline-none placeholder:text-gray-600 focus:border-accent-green focus:ring-1 focus:ring-accent-green"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={isSaving || !confirmed}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-accent-green px-5 py-2.5 text-sm font-semibold text-brand-dark transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-green"
          >
            <Check size={16} />
            {isSaving ? "Guardando..." : saveLabel}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancelEdit}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-brand-border px-4 py-2.5 text-sm text-gray-300 transition hover:text-white disabled:opacity-50"
          >
            <X size={15} /> Cancelar
          </button>
        </div>
      </div>
      {helperText && <p className="mt-3 text-xs text-gray-500">{helperText}</p>}
    </div>
  );
}
