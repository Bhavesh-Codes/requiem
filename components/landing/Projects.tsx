"use client";

import { useRef, useState, type CSSProperties } from "react";
import { NotePage } from "./art";
import { ButtonAlt } from "./Button";
import { gsap } from "./gsap";
import { useSlider } from "./useSlider";

type Kind = "erd" | "os" | "math" | "net" | "chem" | "tree";

const PROJECTS: {
  title: string;
  text: string;
  bg: string;
  fg: string;
  kind: Kind;
  page: string;
  tags: [string, string, string?][];
  badge: [string, string];
}[] = [
  {
    title: "DBMS Unit 3",
    text: "Normalization, ER models and SQL joins, all in one notebook.",
    bg: "#8e88b5",
    fg: "#fff",
    kind: "erd",
    page: "Normalization",
    tags: [["24 pages", "var(--pale-green)"], ["Handwritten", "var(--yellow)"], ["Diagrams", "#000", "#fff"]],
    badge: ["Sample", "var(--green)"],
  },
  {
    title: "Operating Systems",
    text: "Scheduling, deadlocks and memory management, drawn out step by step.",
    bg: "#c5e03d",
    fg: "#000",
    kind: "os",
    page: "OS layers",
    tags: [["18 pages", "#000", "#fff"], ["Diagrams", "var(--cyan)"], ["Quiz ready", "var(--pale-yellow)"]],
    badge: ["Sample", "var(--green)"],
  },
  {
    title: "Engineering Maths II",
    text: "Integrals, series and every formula you keep forgetting.",
    bg: "#214e3b",
    fg: "#fff",
    kind: "math",
    page: "Integration",
    tags: [["32 pages", "var(--pale-green)"], ["Formulas", "var(--periwinkle)", "#000"], ["Typed + drawn", "var(--yellow)"]],
    badge: ["Sample", "var(--magenta)"],
  },
  {
    title: "Computer Networks",
    text: "Layers, protocols and packet journeys from socket to switch.",
    bg: "#ffee00",
    fg: "#000",
    kind: "net",
    page: "OSI model",
    tags: [["21 pages", "#000", "#fff"], ["Flashcards", "var(--pale-pink)"]],
    badge: ["Sample", "var(--green)"],
  },
  {
    title: "Organic Chemistry",
    text: "Reaction mechanisms and structures, redrawn until they stick.",
    bg: "#2bb0ee",
    fg: "#000",
    kind: "chem",
    page: "Benzene",
    tags: [["27 pages", "var(--pale-yellow)"], ["Structures", "#000", "#fff"], ["Revision sheet", "var(--pale-green)"]],
    badge: ["Sample", "var(--green)"],
  },
  {
    title: "Data Structures",
    text: "Trees, graphs and heaps with the diagrams right beside the code.",
    bg: "#ff7ad9",
    fg: "#000",
    kind: "tree",
    page: "Binary trees",
    tags: [["15 pages", "#000", "#fff"], ["Diagrams", "var(--cyan)"], ["Quiz ready", "var(--pale-yellow)"]],
    badge: ["Sample", "var(--green)"],
  },
];

const BASE = [
  { r: -2.4, y: 1.4 },
  { r: 3.2, y: -1.6 },
  { r: -1.8, y: 1.8 },
  { r: 2.6, y: -0.8 },
  { r: -3, y: 1.2 },
  { r: 2.2, y: -1.4 },
];

const NavArrow = () => (
  <svg className="books-slider__controls-button-icon" viewBox="0 0 18 16" fill="none" aria-hidden="true">
    <path d="M1.5 8h14M9.5 1.8 16 8l-6.5 6.2" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function Projects() {
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ atStart: true, atEnd: false });

  const api = useSlider(wrap, track, {
    lerp: 0.225,
    endPad: 32,
    onState: setEdge,
    onItem: (el, norm, i) => {
      const s = Math.sin(gsap.utils.clamp(-2, 2, norm) * 1.2);
      const b = BASE[i % BASE.length];
      el.style.setProperty("--tilt", `${(b.r + s * 3).toFixed(2)}deg`);
      el.style.setProperty("--lift", `${(b.y - Math.abs(s) * 1.1).toFixed(2)}em`);
    },
  });

  return (
    <section id="projects" className="books is--bg-white" data-books-slider>
      <div className="books__inner">
        <div className="books__header u-container">
          <div className="books__text-outer">
            <div className="books__text-wrap">
              <p className="hand books__text" data-handwritten-text-inview>
                Every subject gets its own notebook
              </p>
            </div>
          </div>
          <div className="books__header-content">
            <h2 className="books__title h-l">One notebook per subject</h2>
            <p className="books__paragraph p-regular">
              Make a project for each subject and fill it with pages, handwritten,
              typed or both. A typical project holds 10 to 40 pages.
            </p>
          </div>
        </div>

        <div className="books-slider" ref={wrap} data-books-slider-wrapper>
          <ul className="books-slider__list" ref={track}>
            {PROJECTS.map((p) => (
              <li
                className="books-slider__list-item"
                key={p.title}
                style={{ "--card": p.bg, "--card-fg": p.fg } as CSSProperties}
              >
                <article className="books-slider__item">
                  <div className="books-slider__item-inner">
                    <div className="books-slider__item-bg-ears" aria-hidden="true">
                      <span className="books-slider__item-bg-left-ear" />
                      <span className="books-slider__item-bg-right-ear" />
                    </div>
                    <div className="books-slider__item-bg-bottom" aria-hidden="true" />
                    <div className="books-slider__item-bg" />
                    <div className="books-slider__item-container">
                      <div className="books-slider__item-cover">
                        <NotePage title={p.page} kind={p.kind} />
                        <span className="books-slider__badge" style={{ background: p.badge[1] }}>
                          {p.badge[0]}
                        </span>
                      </div>
                      <div className="books-slider__item-content">
                        <div className="books-slider__item-text">
                          <h3 className="books-slider__item-title h-s">{p.title}</h3>
                          <p className="books-slider__item-paragraph p-small">{p.text}</p>
                        </div>
                        <ul className="books-slider__genre-list">
                          {p.tags.map(([t, bg, fg]) => (
                            <li className="tag-small" key={t} style={{ background: bg, color: fg ?? "#000" }}>
                              <span className="tag-small__text">{t}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="books-slider__item-cta">
                      <ButtonAlt>Open notebook</ButtonAlt>
                    </div>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </div>

        <div className="books-slider__controls home">
          <button
            type="button"
            className="books-slider__controls-button is--previous"
            aria-label="Previous projects"
            disabled={edge.atStart}
            onClick={() => api.current?.prev()}
          >
            <span className="books-slider__controls-button-bg" />
            <span className="books-slider__controls-button-icon-wrap"><NavArrow /></span>
          </button>
          <button
            type="button"
            className="books-slider__controls-button"
            aria-label="Next projects"
            disabled={edge.atEnd}
            onClick={() => api.current?.next()}
          >
            <span className="books-slider__controls-button-bg" />
            <span className="books-slider__controls-button-icon-wrap"><NavArrow /></span>
          </button>
        </div>
      </div>
    </section>
  );
}
