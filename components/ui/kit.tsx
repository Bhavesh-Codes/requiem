"use client";

import Link from "next/link";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";
import { LogoMark } from "@/components/landing/art";

/* -------------------------------------------------------------------------- */
/*  Kitaabi workspace kit: calm, flat and fast. Only colour/transform         */
/*  transitions, no animation libraries.                                       */
/* -------------------------------------------------------------------------- */

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "accent" | "soft" | "outline" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "icon" | "icon-sm";

const BASE =
  "inline-flex shrink-0 select-none items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-[transform,background-color,color,box-shadow] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-black text-white hover:bg-brand-violet",
  accent: "bg-brand-magenta text-white hover:brightness-110",
  soft: "bg-brand-pale-yellow text-black hover:bg-white",
  outline: "border-2 border-black bg-white text-black hover:bg-brand-pale-yellow",
  ghost: "bg-transparent text-black hover:bg-black/10",
  danger: "bg-red-600 text-white hover:bg-red-700",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-4 text-sm",
  lg: "h-11 px-6 text-[15px]",
  icon: "size-9",
  "icon-sm": "size-7",
};

/** Class string for buttons and links that should look like buttons. */
export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cx(BASE, VARIANTS[variant], SIZES[size], extra);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

/* ---- form fields ---- */

export const inputClass =
  "h-10 w-full rounded-full border-2 border-transparent bg-brand-soft-blue px-4 text-sm font-semibold text-black outline-none transition-colors placeholder:font-medium placeholder:text-black/40 hover:bg-brand-pale-blue focus:border-black focus:bg-white";

export const textareaClass =
  "w-full resize-none rounded-2xl border-2 border-transparent bg-brand-soft-blue px-4 py-2.5 text-sm font-medium text-black outline-none transition-colors placeholder:text-black/40 hover:bg-brand-pale-blue focus:border-black focus:bg-white";

export const selectClass =
  "h-9 w-full cursor-pointer rounded-full border-2 border-transparent bg-brand-soft-blue px-3 text-[13px] font-semibold text-black outline-none transition-colors hover:bg-brand-pale-blue focus:border-black focus:bg-white";

/* ---- brand ---- */

export function AppLogo({ href = "/dashboard", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 text-black" aria-label="Kitaabi home">
      <LogoMark className={compact ? "size-7" : "size-8"} />
      <span className={cx("font-display leading-none tracking-tight", compact ? "text-[22px]" : "text-[26px]")}>
        Kitaabi
      </span>
    </Link>
  );
}

/** Centered brand mark with a label: used while data loads. */
export function Loading({ label = "Loading…", fullscreen = true }: { label?: string; fullscreen?: boolean }) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center gap-3 text-sm font-semibold text-black/60",
        fullscreen ? "min-h-screen bg-brand-paper" : "h-full w-full",
      )}
      role="status"
    >
      <LogoMark className="size-10 animate-pulse text-black" />
      {label}
    </div>
  );
}

/* ---- dialogs ---- */

export function Dialog({
  title,
  children,
  onClose,
  width = "max-w-sm",
}: {
  title: ReactNode;
  children: ReactNode;
  onClose: () => void;
  width?: string;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          "flex max-h-[90vh] w-full flex-col rounded-3xl border-2 border-black bg-white p-6 shadow-pop",
          width,
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h3 className="font-display text-2xl leading-tight tracking-tight">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-full text-black/60 transition-colors hover:bg-black/10 hover:text-black"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  onConfirm,
  onCancel,
}: {
  title: ReactNode;
  message?: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog title={title} onClose={onCancel}>
      {message && <p className="text-sm font-medium text-black/70">{message}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

/** Small rounded label, e.g. "PDF" or a count. */
export function Chip({
  children,
  tone = "yellow",
  className,
}: {
  children: ReactNode;
  tone?: "yellow" | "blue" | "green" | "pink" | "black" | "orange";
  className?: string;
}) {
  const tones = {
    yellow: "bg-brand-pale-yellow text-black",
    blue: "bg-brand-pale-blue text-black",
    green: "bg-brand-pale-green text-black",
    pink: "bg-brand-pale-pink text-black",
    orange: "bg-brand-pale-orange text-black",
    black: "bg-black text-white",
  };
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>
      {children}
    </span>
  );
}
