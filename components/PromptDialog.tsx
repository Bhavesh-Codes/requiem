"use client";

import { useEffect, useRef } from "react";
import { Button, Dialog, inputClass } from "@/components/ui/kit";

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
    <Dialog title={title} onClose={onCancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(inputRef.current?.value ?? "");
        }}
      >
        <input
          ref={inputRef}
          autoFocus
          defaultValue={initialValue}
          placeholder={placeholder}
          className={inputClass}
        />
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="accent">
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
