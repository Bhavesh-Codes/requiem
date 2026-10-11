"use client";

import { useEffect, useRef } from "react";

export function PromptDialog({
  title,
  initialValue = "",
  placeholder,
  confirmLabel = "Save",
  onConfirm,
  onCancel,
}: {
  title: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.select();
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <form
        className="bg-white rounded-xl p-6 max-w-sm w-full shadow-lg"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(inputRef.current?.value ?? "");
        }}
      >
        <h3 className="font-semibold text-zinc-900 mb-3">{title}</h3>
        <input
          ref={inputRef}
          autoFocus
          defaultValue={initialValue}
          placeholder={placeholder}
          onKeyDown={(e) => e.key === "Escape" && onCancel()}
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
        />
        <div className="flex justify-end gap-2 mt-5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-sm border border-zinc-200 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-lg px-3 py-1.5 text-sm bg-zinc-900 text-white hover:bg-zinc-700"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
