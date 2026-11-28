"use client";

import { useEffect, useId, useRef } from "react";

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string; // e.g. "Leave", "Give up"
  cancelLabel?: string; // the safe choice, focused first
  onConfirm: () => void;
  onCancel: () => void;
};

// A question in the middle of the screen ("Leave this duel?") with a safe choice and a red one.
// Used by the game screens' back buttons. It is a plain overlay rather than the browser's top-layer <dialog>:
// `fixed` inside the game screen, so on phones where the game screen is turned sideways it turns with it.
// Keyboard: the safe choice gets focus, Esc cancels, and focus goes back to the button that opened it.
export function ConfirmDialog({ open, title, message, confirmLabel, cancelLabel = "Stay", onConfirm, onCancel }: ConfirmDialogProps) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[900] grid place-items-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel(); // a press on the dimmed background = stay
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        className="flex w-full max-w-sm flex-col gap-3 rounded-3xl border border-white/15 bg-slate-950/95 p-6 text-center text-white shadow-2xl shadow-black/60"
      >
        <h2 id={`${id}-title`} className="text-xl font-bold">
          {title}
        </h2>
        <p id={`${id}-message`} className="text-white/75">
          {message}
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-xl px-4 py-2.5 font-semibold text-white ring-1 ring-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="cursor-pointer rounded-xl bg-gradient-to-b from-rose-500 to-rose-700 px-4 py-2.5 font-bold text-white shadow-md shadow-rose-950/50 hover:from-rose-400 hover:to-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
