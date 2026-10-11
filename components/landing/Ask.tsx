"use client";

import { useRef } from "react";
import { ButtonAlt } from "./Button";
import { gsap, SplitText } from "./gsap";
import { reducedMotion, useGsap } from "./useGsap";

export function Ask() {
  const root = useRef<HTMLElement>(null);

  // Messages pop in one after another when the demo scrolls into view.
  useGsap(() => {
    if (reducedMotion()) return;
    const el = root.current!;
    const msgs = gsap.utils.toArray<HTMLElement>("[data-chat-msg]", el);
    const decor = gsap.utils.toArray<HTMLElement>("[data-ask-decor]", el);
    const answers = gsap.utils.toArray<HTMLElement>("[data-chat-type]", el);

    gsap.set(msgs, { opacity: 0, y: "1.2em", scale: 0.92, transformOrigin: "0 100%" });
    gsap.set(decor, { scale: 0, rotate: () => gsap.utils.random(-30, 30) });

    const splits = answers.map(
      (a) => new SplitText(a, { type: "words", wordsClass: "split-word" }),
    );
    splits.forEach((s) => gsap.set(s.words, { opacity: 0 }));

    const tl = gsap.timeline({
      scrollTrigger: { trigger: el.querySelector(".exclusive-slider__item"), start: "top 70%", once: true },
    });
    msgs.forEach((m, i) => {
      tl.to(m, { opacity: 1, y: "0em", scale: 1, duration: 0.7, ease: "elastic.out(1, 0.75)" }, i * 1.15);
      const s = splits.find((sp) => m.contains(sp.elements[0]));
      if (s) tl.to(s.words, { opacity: 1, duration: 0.01, stagger: 0.045 }, i * 1.15 + 0.25);
    });
    tl.to(decor, { scale: 1, rotate: (i, t) => t.dataset.rot ?? 0, duration: 0.95, ease: "elastic.out(1, 0.75)", stagger: 0.088 }, 0.2);
  }, root);

  return (
    <section ref={root} className="exclusive is--bg-white">
      <div className="exclusive__inner">
        <div className="exclusive__header u-container">
          <div className="exclusive__header-content">
            <h2 className="exclusive__title h-l">Ask your notes</h2>
            <p className="exclusive__paragraph p-regular">
              Answers come only from what you wrote, with the page cited. Ask about
              something that isn&apos;t there and it tells you so.
            </p>
          </div>
        </div>

        <div className="exclusive-slider__list-item">
          <div className="exclusive-slider__item">
            <div className="exclusive-slider__item-outer">
              <div className="exclusive-slider__item-inner">
                <div className="chat">
                  <div className="chat__head">
                    <span className="chat__title">DBMS Unit 3</span>
                    <span className="chat__scope"><b>This page</b><i>Whole project</i><i>Selection</i></span>
                  </div>

                  <div className="chat__body">
                    <div className="chat__msg chat__msg--me" data-chat-msg>
                      What is third normal form?
                    </div>
                    <div className="chat__msg chat__msg--ai" data-chat-msg>
                      <p data-chat-type>
                        A table is in 3NF when every non-key attribute depends only on the key, with no transitive dependencies.
                      </p>
                      <span className="chat__chips"><b>Page 3</b><b>Page 7</b></span>
                    </div>
                    <div className="chat__msg chat__msg--me" data-chat-msg>
                      What is Kubernetes?
                    </div>
                    <div className="chat__msg chat__msg--ai chat__msg--none" data-chat-msg>
                      <p data-chat-type>That isn&apos;t in your notes. Want a general explanation, clearly marked as such?</p>
                    </div>
                  </div>

                  <div className="chat__input"><span>Ask your notes…</span><i aria-hidden="true">↑</i></div>
                </div>
              </div>

              <div className="exclusive-slider__add-on" aria-hidden="true">
                <div className="exclusive-slider__quote-01" data-ask-decor data-rot="-12">
                  <p className="exclusive-slider__handwritten-text hand">Answers come only from your own notes</p>
                </div>
                <div className="exclusive-slider__quote-02" data-ask-decor data-rot="5">
                  <p className="exclusive-slider__handwritten-text hand is--quote-02">Tap a page chip to jump straight there</p>
                </div>
                <span className="exclusive-slider__emoji exclusive-slider__emoji-01" data-ask-decor data-rot="-5">🔍</span>
                <span className="exclusive-slider__emoji exclusive-slider__emoji-02" data-ask-decor data-rot="-10">👀</span>
                <span className="exclusive-slider__emoji exclusive-slider__emoji-03" data-ask-decor data-rot="-10">✨</span>
                <div className="exclusive-slider__authors" data-ask-decor data-rot="4">
                  <h3 className="exclusive-slider__authors-title">Sources</h3>
                  <p className="exclusive-slider__authors-paragraph">
                    Page 3, Normal forms
                    <br />
                    Page 7, Functional dependencies
                  </p>
                </div>
              </div>

              <div className="exclusive-slider__cta">
                <ButtonAlt href="/sign-in">Try it on your notes</ButtonAlt>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
