import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** "insight": the business assistant's modals, taller than wide so more fits in one view. */
  size?: "default" | "wide" | "insight";
  className?: string;
  bodyClassName?: string;
  closeDisabled?: boolean;
}

export function Modal({ open, title, onClose, children, size = "default", className = "", bodyClassName = "", closeDisabled = false }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      aria-labelledby={titleId}
      className={`m-auto ${size === "insight" ? "max-h-[calc(100dvh-1.5rem)]" : "max-h-[calc(100dvh-2rem)]"} w-[calc(100%-2rem)] ${size === "insight" ? "max-w-[52rem]" : size === "wide" ? "max-w-4xl" : "max-w-xl"} overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 open:flex open:flex-col ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
        <h2 className="font-display text-lg font-bold" id={titleId}>{title}</h2>
        <Button aria-label="Đóng" disabled={closeDisabled} onClick={onClose} size="icon" type="button" variant="ghost">
          <X size={18} />
        </Button>
      </div>
      <div className={`min-h-0 ${size === "insight" ? "max-h-[calc(100dvh-6rem)]" : "max-h-[70vh]"} overflow-y-auto p-5 ${bodyClassName}`}>{children}</div>
    </dialog>
  );
}
