"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminAssistantPanel } from "@/components/AdminAssistantPanel";

export function AdminAssistantBubble() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        "button, input, textarea, select, a[href], [tabindex]:not([tabindex='-1'])"
      ) || []).filter((element) => !element.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus());
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        ref={triggerRef}
        aria-label="Open admin assistant"
        className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-300 focus:ring-offset-2 md:bottom-5"
      >
        <span aria-hidden="true">✦</span>
        Ask
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/30 p-3 sm:items-center"
          role="presentation"
          onClick={close}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-assistant-bubble-title"
            className="max-h-[calc(100vh-1.5rem)] w-full max-w-2xl overflow-y-auto"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={close}
                className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-stone-600 shadow"
              >
                Close
              </button>
            </div>
            <div id="admin-assistant-bubble-title" className="sr-only">
              Admin assistant
            </div>
            <AdminAssistantPanel />
          </div>
        </div>
      )}
    </>
  );
}
