"use client";

import "./landing.css";
import "./landing-2.css";
import "./landing-3.css";
import "./auth.css";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BlobBg, LogoFull, LogoMark } from "./art";
import { Button, ButtonAlt } from "./Button";
import { fontClassName } from "./fonts";
import { gsap } from "./gsap";
import { Notebook3D } from "./Notebook3D";
import { reducedMotion, useGsap } from "./useGsap";

function GoogleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const COPY = {
  signIn: {
    submit: "Sign in",
    google: "Continue with Google",
    toggle: "New here? Create an account",
  },
  signUp: {
    submit: "Create account",
    google: "Sign up with Google",
    toggle: "Already have an account? Sign in",
  },
} as const;

const TITLE = "Start your first notebook";

// Return to the page that sent the user here (e.g. a group invite link).
// Only same-site paths, so the redirect can't send people elsewhere.
function nextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

export default function AuthPage() {
  const { signIn } = useAuthActions();
  const router = useRouter();
  const [flow, setFlow] = useState<"signIn" | "signUp">("signIn");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const copy = COPY[flow];

  /* ---------- entrance + ambient motion ---------- */
  useGsap(() => {
    const el = root.current!;
    const blobs = el.querySelectorAll<SVGPathElement>("[data-auth-blob] path");
    gsap.utils.toArray<HTMLElement>("[data-auth-float]").forEach((b) => {
      const [rx, ry, rz] = (b.dataset.rot ?? "0,0,0").split(",").map(Number);
      gsap.set(b, { rotationX: rx, rotationY: ry, rotationZ: rz, transformPerspective: 1400 });
    });
    if (reducedMotion()) return;

    gsap.set(blobs, { attr: { "stroke-width": 0 }, transformOrigin: "center", transformBox: "fill-box" });
    gsap
      .timeline({ repeat: -1 })
      .to(blobs, { attr: { "stroke-width": 50 }, rotate: 2, duration: 3, ease: "sine.inOut" })
      .to(blobs, { attr: { "stroke-width": 0 }, rotate: 0, duration: 3, ease: "sine.inOut" });

    const tl = gsap.timeline({ defaults: { ease: "elastic.out(1, 0.75)" } });
    tl.from(".auth__top > *", { y: "-2em", opacity: 0, duration: 0.6, stagger: 0.08, ease: "energy" }, 0)
      .from(".auth__card", { scale: 0.86, y: "5em", rotate: 3, opacity: 0, duration: 1.1 }, 0.15)
      .from(".auth__ears span", { scale: 0, duration: 0.8, stagger: 0.08 }, 0.7)
      .from(".auth__book", { y: "14em", rotate: -20, opacity: 0, duration: 1.2, stagger: 0.12 }, 0.2);

    const books = gsap.utils.toArray<HTMLElement>("[data-auth-float]");
    books.forEach((b, i) =>
      gsap.to(b, { y: "+=0.8em", rotationZ: `+=${i % 2 ? -2 : 2}`, duration: 3 + i, ease: "sine.inOut", yoyo: true, repeat: -1 }),
    );

    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const mids = gsap.utils.toArray<HTMLElement>("[data-auth-mid]");
    const qs = mids.map((m, i) => ({
      x: gsap.quickTo(m, "x", { duration: 0.9, ease: "power3.out" }),
      y: gsap.quickTo(m, "y", { duration: 0.9, ease: "power3.out" }),
      d: i ? 0.6 : 1,
    }));
    const move = (e: MouseEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      qs.forEach((q) => {
        q.x(nx * -40 * q.d);
        q.y(ny * -28 * q.d);
      });
    };
    window.addEventListener("mousemove", move);
    return () => window.removeEventListener("mousemove", move);
  }, root);

  // the headline springs in again whenever the mode changes
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      gsap.from(".auth__word", {
        yPercent: -10,
        xPercent: 40,
        scaleY: 0.1,
        scaleX: 0.85,
        rotate: 8,
        opacity: 0,
        transformOrigin: "top left",
        duration: 0.875,
        stagger: 0.07,
        delay: 0.45,
        ease: "elastic.out(1,0.72)",
      });
      return;
    }
  }, [flow]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const formData = new FormData(e.currentTarget);
    formData.set("flow", flow);
    try {
      await signIn("password", formData);
      router.replace(nextPath());
    } catch {
      toast.error(
        flow === "signIn"
          ? "Could not sign in. Check your email and password."
          : "Could not sign up. Use a valid email and a password of 8+ characters.",
      );
      if (card.current && !reducedMotion())
        gsap.fromTo(card.current, { x: -14 }, { x: 0, duration: 0.7, ease: "elastic.out(1, 0.3)" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={root} className={`rq auth ${fontClassName}`}>
      <div className="auth__bg" aria-hidden="true" data-auth-blob>
        <BlobBg variant="hero" className="auth__bg-svg" animate={false} />
      </div>

      <div className="auth__books" aria-hidden="true">
        <div className="auth__book auth__book--teal" data-auth-float-wrap>
          <div data-auth-mid>
            <div data-auth-float data-rot="14,-16,-26">
              <Notebook3D w={27} h={37} d={3.6} cover="#1b8f96" spine="#0f5d63" label="DBMS Unit 3" />
            </div>
          </div>
        </div>
        <div className="auth__book auth__book--blue">
          <div data-auth-mid>
            <div data-auth-float data-rot="16,-26,16">
              <Notebook3D w={27} h={37} d={3.6} cover="#1f3a8f" spine="#d9609f" label="Operating Systems" />
            </div>
          </div>
        </div>
      </div>

      <header className="auth__top">
        <Link href="/" className="header__title-link" aria-label="Kitaabi, back to home">
          <LogoFull />
        </Link>
        <Button href="/" className="auth__back">
          Back to home
        </Button>
      </header>

      <main className="auth__main">
        <section className="auth__intro">
          <h1 className="auth__title h-xxl" aria-label={TITLE}>
            {TITLE.split(" ").map((w, i) => (
              <span key={i} className="auth__word" aria-hidden="true">
                {w}
              </span>
            ))}
          </h1>
        </section>

        <section ref={card} className="auth__card" aria-label={flow === "signIn" ? "Sign in" : "Sign up"}>
          <div className="auth__ears" aria-hidden="true">
            <span />
            <span />
          </div>

          <div className="auth__switch" role="tablist" aria-label="Account">
            {(["signIn", "signUp"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={flow === f}
                className={flow === f ? "is--on" : ""}
                onClick={() => setFlow(f)}
              >
                {f === "signIn" ? "Sign in" : "Sign up"}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="auth__google"
            onClick={() => void signIn("google", { redirectTo: nextPath() })}
          >
            <GoogleIcon />
            <span>{copy.google}</span>
          </button>

          <div className="auth__or" aria-hidden="true">
            <span />
            or
            <span />
          </div>

          <form onSubmit={onSubmit} className="auth__form">
            <label className="auth__field">
              <span className="auth__label">Email</span>
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@college.edu"
                className="auth__input"
              />
            </label>
            <label className="auth__field">
              <span className="auth__label">Password</span>
              <span className="auth__pw">
                <input
                  name="password"
                  type={show ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete={flow === "signIn" ? "current-password" : "new-password"}
                  placeholder="8+ characters"
                  className="auth__input"
                />
                <button
                  type="button"
                  className="auth__eye"
                  aria-label={show ? "Hide password" : "Show password"}
                  aria-pressed={show}
                  onClick={() => setShow((s) => !s)}
                >
                  {show ? "Hide" : "Show"}
                </button>
              </span>
            </label>

            <div className="auth__submit">
              <ButtonAlt type="submit" disabled={busy}>
                {busy ? "Please wait…" : copy.submit}
              </ButtonAlt>
            </div>
          </form>

          <button type="button" className="auth__toggle hand" onClick={() => setFlow(flow === "signIn" ? "signUp" : "signIn")}>
            {copy.toggle}
          </button>

          <LogoMark className="auth__egg egg" />
        </section>
      </main>
    </div>
  );
}
