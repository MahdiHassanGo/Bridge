"use client";

import { X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { LeadCreateForm } from "@/features/leads/components/LeadCreateForm";
import type { Lead } from "@/types/leads";

const FOCUSABLE =
  "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])";

interface NewLeadPanelProps {
  onCreated: (lead: Lead) => void;
  onClose: () => void;
}

/** Side panel with the new lead form. Asks before closing once something has been typed. */
export function NewLeadPanel({ onCreated, onClose }: NewLeadPanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmingDiscard(true);
    } else {
      onClose();
    }
  }, [isDirty, onClose]);

  const keepEditing = useCallback(() => {
    setConfirmingDiscard(false);
    panelRef.current?.querySelector<HTMLElement>("form input")?.focus();
  }, []);

  useEffect(() => {
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("form input")?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, []);

  useEffect(() => {
    // While the discard question is open, Escape belongs to that dialog.
    if (confirmingDiscard) {
      return;
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        requestClose();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [confirmingDiscard, requestClose]);

  /** Keep Tab inside the panel while it covers the page. */
  function trapFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Tab") {
      return;
    }
    const items = event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE);
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end">
        <div
          className="absolute inset-0 bg-slate-900/40"
          onClick={requestClose}
          aria-hidden="true"
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onKeyDown={trapFocus}
          onChange={() => setIsDirty(true)}
          className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-xl"
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
            <div>
              <h2
                id={titleId}
                className="text-base font-semibold text-slate-900"
              >
                New lead
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Only the title and customer name are required
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700"
              aria-label="Close new lead"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <LeadCreateForm onCreated={onCreated} onCancel={requestClose} />
        </div>
      </div>

      <ConfirmDialog
        open={confirmingDiscard}
        title="Discard this lead?"
        description="What you typed has not been saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={onClose}
        onCancel={keepEditing}
      />
    </>
  );
}
