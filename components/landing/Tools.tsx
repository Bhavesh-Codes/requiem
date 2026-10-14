"use client";

import { useRef, useState, type ReactNode } from "react";
import { LogoMark } from "./art";
import { gsap, ScrollTrigger } from "./gsap";
import { reducedMotion, useGsap } from "./useGsap";
import { useSlider } from "./useSlider";

/* ------------------------------ mock interfaces ------------------------------ */

const MockSummary = () => (
  <div className="mock">
    <div className="mock__tabs"><span className="is-on">This page</span><span>Whole project</span></div>
    <h4 className="mock__h">Summary</h4>
    <p className="mock__lead">Normalization splits a table to cut redundancy and update anomalies.</p>
    <div className="mock__label">Key points</div>
    <ul className="mock__list">
      <li>1NF: no repeating groups</li>
      <li>2NF: no partial dependencies</li>
      <li>3NF: no transitive dependencies</li>
    </ul>
    <div className="mock__label">Key terms</div>
    <div className="mock__chips"><span>Candidate key</span><span>Anomaly</span><span>Dependency</span></div>
  </div>
);

const MockQuiz = () => (
  <div className="mock">
    <div className="mock__meta"><span>Q3 of 10</span><span>Medium · MCQ</span></div>
    <h4 className="mock__q">Which normal form removes transitive dependencies?</h4>
    {[
      ["A", "1NF", ""],
      ["B", "2NF", ""],
      ["C", "3NF", "is-right"],
      ["D", "BCNF", ""],
    ].map(([k, t, c]) => (
      <div key={k} className={`mock__opt ${c}`}><b>{k}</b>{t}{c && <i>✓</i>}</div>
    ))}
    <div className="mock__foot"><span className="mock__pill">Source: Page 3</span><span className="mock__small">Topic: Normal forms</span></div>
  </div>
);

const MockFlash = () => (
  <div className="mock mock--center">
    <div className="mock__meta"><span>Card 4 of 18</span><span>Page 3</span></div>
    <div className="mock__flip">
      <span className="mock__small">Front</span>
      <h4 className="mock__q">What is a candidate key?</h4>
      <span className="mock__hint">tap to flip ↻</span>
    </div>
    <div className="mock__btns"><span className="is-learn">Still learning</span><span className="is-know">Know it</span></div>
  </div>
);

const MockSheet = () => (
  <div className="mock mock--sheet">
    <h4 className="mock__h">Revision sheet</h4>
    <div className="mock__label">Key concepts</div>
    <p className="mock__lead">Functional dependencies, keys, anomalies</p>
    <div className="mock__label">Definitions</div>
    <p className="mock__lead">3NF: every non-key attribute depends only on the key.</p>
    <div className="mock__label">Formula</div>
    <div className="mock__formula">∫ u dv = uv − ∫ v du</div>
    <div className="mock__label">Likely exam questions</div>
    <ul className="mock__list"><li>Normalise this table to 3NF</li><li>Explain BCNF with an example</li></ul>
  </div>
);

const MockRefine = () => (
  <div className="mock">
    <div className="mock__label">Original</div>
    <p className="mock__old">normalisation is when u split tables so data isnt repeated and stuff</p>
    <div className="mock__label">Suggestion · Make it exam-ready</div>
    <p className="mock__new">Normalisation is the process of splitting a table into smaller tables to remove redundancy and avoid update anomalies.</p>
    <div className="mock__btns mock__btns--3"><span className="is-know">Accept</span><span>Edit</span><span className="is-learn">Reject</span></div>
    <span className="mock__small">Nothing changes until you accept.</span>
  </div>
);

const MockSelect = () => (
  <div className="mock mock--select">
    <div className="mock__scribbles">
      {[88, 64, 92, 50, 78, 60].map((w, i) => (
        <span key={i} style={{ width: `${w}%` }} />
      ))}
      <div className="mock__lasso" />
      <div className="mock__actions"><span>Explain</span><span>Summarise</span><span>Improve</span></div>
    </div>
    <span className="mock__small">Selection · 2 strokes, 1 text box</span>
  </div>
);

const MockListen = () => (
  <div className="mock mock--center">
    <div className="mock__meta"><span>AI answer</span><span>Page 3 cited</span></div>
    <p className="mock__lead">A table is in 3NF when every non-key attribute depends only on the key.</p>
    <div className="mock__btns"><span className="is-know">🔊 Listen</span></div>
    <span className="mock__small">Read aloud with your device&apos;s voice</span>
  </div>
);

/* ---------------------------------- cards ---------------------------------- */

const TOOLS: { title: string; text: string; emoji: string; n: string; mock: ReactNode; bg: string }[] = [
  { title: "Summaries", text: "A short overview, key points and key terms for a page or the whole project.", emoji: "📝", n: "01", mock: <MockSummary />, bg: "#fff" },
  { title: "Quizzes", text: "Multiple choice, true/false and short answer, graded against your notes.", emoji: "🧠", n: "02", mock: <MockQuiz />, bg: "var(--pale-blue)" },
  { title: "Flashcards", text: "Flip through cards from your pages. The ones you miss come back sooner.", emoji: "🗂️", n: "03", mock: <MockFlash />, bg: "var(--pale-pink)" },
  { title: "Revision sheet", text: "One page of key concepts, definitions, formulas and likely exam questions.", emoji: "📄", n: "04", mock: <MockSheet />, bg: "#fffdf4" },
  { title: "Refine", text: "Simplify, fix grammar or go exam-ready. Nothing changes until you accept.", emoji: "✨", n: "05", mock: <MockRefine />, bg: "var(--pale-green)" },
  { title: "Selection assist", text: "Lasso any part of a page, then explain, summarise or improve just that.", emoji: "🖍️", n: "06", mock: <MockSelect />, bg: "var(--pale-periwinkle)" },
  { title: "Listen", text: "Listen: have any answer read aloud, so notes work for dyslexic, low-vision and tired eyes too.", emoji: "🔊", n: "07", mock: <MockListen />, bg: "#fff" },
];

function Starburst({ n }: { n: string }) {
  const pts = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const r = i % 2 ? 41 : 50;
    return `${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`;
  }).join(" ");
  return (
    <div className="choice-slider__year" data-plop-in-item>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <polygon points={pts} fill="var(--orange)" />
      </svg>
      <span className="choice-slider__year-text h-l">{n}</span>
    </div>
  );
}

const NavArrow = () => (
  <svg className="books-slider__controls-button-icon" viewBox="0 0 18 16" fill="none" aria-hidden="true">
    <path d="M1.5 8h14M9.5 1.8 16 8l-6.5 6.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const RAIN = ["✏️", "📚", "⭐", "💡", "🧠", "📝"];

export function Tools() {
  const root = useRef<HTMLElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ atStart: true, atEnd: false });

  const api = useSlider(wrap, track, { center: true, onState: setEdge });

  // emoji rain (initEmojiRain) + sticker plop-ins
  useGsap(() => {
    if (reducedMotion()) return;
    const el = root.current!;
    const box = el.querySelector<HTMLElement>("[data-emoji-rain-container]")!;
    let running = false;
    let timeout = 0;

    const rain = () => {
      if (running) return;
      running = true;
      const h = box.offsetHeight;
      const made: HTMLElement[] = [];
      const ri = (a: number, b: number) => Math.floor(Math.random() * (b - a + 1)) + a;
      for (let i = 0; i < 40; i++) {
        const scale = Math.random() * 0.7 + 0.4;
        const rot = ri(-28, 28);
        const delay = 0.001 * ri(0, 1250);
        const speed = ri(800, 1800) * 0.001;
        const wrapEl = document.createElement("div");
        wrapEl.className = "choice__single-rain-emoji";
        wrapEl.style.left = `${ri(0, 10)}0%`;
        const child = document.createElement("div");
        child.className = "choice__rain-glyph";
        child.textContent = RAIN[ri(0, RAIN.length - 1)];
        wrapEl.appendChild(child);
        box.appendChild(wrapEl);
        made.push(wrapEl);
        gsap.fromTo(
          wrapEl,
          { y: h, xPercent: -50, rotate: 0.001, scale },
          { y: "-110%", xPercent: -50, rotate: 0.001, delay, ease: "power1.in", duration: speed },
        );
        gsap.fromTo(
          child,
          { xPercent: -25, rotate: rot },
          { xPercent: 25, rotate: -rot, ease: "power1.inOut", delay, duration: 0.8, repeat: -1, yoyo: true },
        );
      }
      timeout = window.setTimeout(() => {
        made.forEach((m) => {
          gsap.killTweensOf([m, m.firstChild]);
          m.remove();
        });
        running = false;
      }, 2750);
    };

    const st = ScrollTrigger.create({
      trigger: el,
      start: "top 80%",
      onEnter: (self) => self.direction === 1 && rain(),
    });

    // initPlopIn for the corner stickers
    el.querySelectorAll<HTMLElement>("[data-plop-in]").forEach((p) => {
      const item = p.querySelector<HTMLElement>("[data-plop-in-item]");
      if (!item) return;
      gsap.set(item, { scale: 0, rotate: -20, y: "-4em" });
      const tl = gsap.timeline({ paused: true }).to(item, {
        scale: 1,
        y: "0em",
        rotate: 11,
        duration: 0.7,
        ease: "elastic.out(1, 0.72)",
      });
      ScrollTrigger.create({ trigger: p, start: "top 80%", end: "bottom top", onEnter: () => tl.play() });
    });

    return () => {
      st.kill();
      window.clearTimeout(timeout);
      box.innerHTML = "";
    };
  }, root);

  return (
    <section ref={root} id="tools" className="choice is--outer-clip is--bg-yellow">
      <div className="choice__emoji-rain-container" data-emoji-rain-container aria-hidden="true" />
      <div className="choice__container u-container">
        <div className="choice__header">
          <div className="choice__visual" data-plop-in aria-hidden="true">
            <span className="choice__sticker" data-plop-in-item>🧠</span>
          </div>
          <div className="choice__visual choice__visual--r" data-plop-in aria-hidden="true">
            <span className="choice__sticker" data-plop-in-item>⭐</span>
          </div>
          <div className="choice__header-content">
            <div className="choice__easter-egg"><LogoMark className="egg" /></div>
            <h2 className="choice__title h-l">Study tools that read your notes</h2>
            <p className="choice__paragraph p-regular">
              Everything is built from your own pages, and every result points back
              to where it came from.
            </p>
          </div>
        </div>

        <div className="choice__content">
          <div className="books-slider choice-slider" ref={wrap}>
            <ul className="choice-slider__list" ref={track}>
              {TOOLS.map((t) => (
                <li className="choice-slider__list-item" key={t.title}>
                  <article className="choice-slider__item">
                    <div className="choice-slider__item-inner">
                      <div className="books-slider__item-bg-ears choice-slider__item-bg-ears" aria-hidden="true">
                        <span className="books-slider__item-bg-left-ear" />
                        <span className="books-slider__item-bg-right-ear" />
                      </div>
                      <div className="choice-slider__item-bg" />
                      <div className="choice-slider__item-container">
                        <div className="choice-slider__item-cover" style={{ background: t.bg }}>
                          {t.mock}
                        </div>
                        <div className="choice-slider__item-text">
                          <h3 className="h-s">{t.title}</h3>
                          <p className="p-small">{t.text}</p>
                        </div>
                      </div>
                      <div className="choice-slider__author" aria-hidden="true"><span>{t.emoji}</span></div>
                      <Starburst n={t.n} />
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          </div>

          <div className="books-slider__controls is--choice-slider">
            <button type="button" className="books-slider__controls-button is--previous" aria-label="Previous tool" disabled={edge.atStart} onClick={() => api.current?.prev()}>
              <span className="books-slider__controls-button-bg" />
              <span className="books-slider__controls-button-icon-wrap"><NavArrow /></span>
            </button>
            <button type="button" className="books-slider__controls-button" aria-label="Next tool" disabled={edge.atEnd} onClick={() => api.current?.next()}>
              <span className="books-slider__controls-button-bg" />
              <span className="books-slider__controls-button-icon-wrap"><NavArrow /></span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
