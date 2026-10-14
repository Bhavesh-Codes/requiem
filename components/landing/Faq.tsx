"use client";

import { useId, useState } from "react";
import { BlobBg, LogoMark } from "./art";
import { ButtonAlt } from "./Button";

const FAQ = [
  {
    q: "Does the AI use the internet to answer?",
    a: "No. Every answer is built from your own notes and cites the page it came from. If your notes don't cover a question, it tells you so instead of guessing.",
  },
  {
    q: "Can it read my handwriting?",
    a: "Yes. Handwritten pages are read with Gemini Vision, and you can check the extracted text for any page. Typed text boxes are used exactly as you wrote them.",
  },
  {
    q: "Can I export my notes?",
    a: "Yes. Export a whole project to PDF with the pages in order, handwriting and typed text included.",
  },
  {
    q: "Does it work on a tablet?",
    a: "Yes. The canvas works with mouse, touch and stylus, and uses pen pressure when your stylus reports it.",
  },
  {
    q: "What can it turn my notes into?",
    a: "Summaries, quizzes (multiple choice, true/false and short answer), flashcards and a one-page revision sheet. Nothing replaces your notes until you accept it.",
  },
  {
    q: "Can I study from just one page?",
    a: "Yes. Every AI action lets you pick the scope: this page, the whole project, or just the part you select on the canvas.",
  },
  {
    q: "Can it read answers aloud?",
    a: "Yes. Tap Listen on any AI answer and it is read aloud using your device's built-in voice. No extra service or sign-up is needed.",
  },
];

const Plus = () => (
  <svg viewBox="0 0 20 20" fill="none" width="100%" className="accordion__icon-plus" aria-hidden="true">
    <path fill="currentColor" d="M7.84 18.8v-7H1.12V7.88h6.72V.96h4.32v6.92h6.76v3.92h-6.76v7z" />
  </svg>
);
const Minus = () => (
  <svg viewBox="0 0 20 20" fill="none" width="100%" className="accordion__icon-minus" aria-hidden="true">
    <path fill="currentColor" d="M3.8 7.9h12.4v4.04H3.8z" />
  </svg>
);

function Item({ q, a, hidden }: { q: string; a: string; hidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={`accordion__details ${open ? "is--active" : ""} ${hidden ? "is--hidden" : ""}`}>
      <h3 className="accordion__title-h">
        <button
          type="button"
          className="accordion__summary"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="accordion__title-wrap">
            <span className="accordion__title p-large">{q}</span>
            <span className="accordion__icon-wrap">
              <Plus />
              <Minus />
            </span>
          </span>
        </button>
      </h3>
      <div className="accordion__content" id={id} role="region">
        <div className="accordion__content-clip">
          <div className="accordion__content-inner">
            <p>{a}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Faq() {
  const [all, setAll] = useState(false);
  return (
    <section id="faq" className="faq is--bg-white">
      <div className="faq__bg" aria-hidden="true">
        <BlobBg variant="faq" className="faq__bg-svg" small />
      </div>
      <div className="faq__container u-container">
        <div className="faq__inner">
          <div className="faq__header">
            <h2 className="h-l">Common questions</h2>
          </div>
          <div className="faq__content">
            {FAQ.map((f, i) => (
              <Item key={f.q} q={f.q} a={f.a} hidden={!all && i >= 3} />
            ))}
            <ButtonAlt onClick={() => setAll((a) => !a)} className="faq__more">
              {all ? "Show fewer" : "Show all FAQ"}
            </ButtonAlt>
          </div>
        </div>
      </div>
      <div className="faq__logo-easter-egg">
        <LogoMark className="egg" />
      </div>
    </section>
  );
}
