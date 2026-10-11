"use client";

import { useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export default function SignInPage() {
  const { signIn } = useAuthActions();
  const router = useRouter();
  const [flow, setFlow] = useState<"signIn" | "signUp">("signIn");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const formData = new FormData(e.currentTarget);
    formData.set("flow", flow);
    try {
      await signIn("password", formData);
      router.replace("/dashboard");
    } catch {
      toast.error(
        flow === "signIn"
          ? "Could not sign in. Check your email and password."
          : "Could not sign up. Use a valid email and a password of 8+ characters.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm border border-zinc-200">
        <h1 className="text-2xl font-semibold text-zinc-900 mb-1">
          {flow === "signIn" ? "Welcome back" : "Create your account"}
        </h1>
        <p className="text-sm text-zinc-500 mb-6">
          {flow === "signIn"
            ? "Sign in to open your notebooks."
            : "Sign up to start taking notes."}
        </p>
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <input
            name="email"
            type="email"
            required
            placeholder="Email"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
          <input
            name="password"
            type="password"
            required
            minLength={8}
            placeholder="Password (8+ characters)"
            className="rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900"
          />
          <button
            type="submit"
            disabled={busy}
            className="mt-2 rounded-lg bg-zinc-900 py-2 text-white text-sm font-medium hover:bg-zinc-700 disabled:opacity-50"
          >
            {busy ? "Please wait…" : flow === "signIn" ? "Sign in" : "Sign up"}
          </button>
        </form>
        <button
          onClick={() => setFlow(flow === "signIn" ? "signUp" : "signIn")}
          className="mt-4 text-sm text-zinc-500 hover:text-zinc-900"
        >
          {flow === "signIn"
            ? "New here? Create an account"
            : "Already have an account? Sign in"}
        </button>
      </div>
    </div>
  );
}
