export const EXTRACTION_PROMPT = `You are reading a student's handwritten/typed study notes from an image of one notebook page.
Extract everything faithfully. Return:
- text: all readable text on the page, in reading order, as markdown. Describe any diagrams inline like: [Diagram: ...description...]. Write formulas in LaTeX.
- topics: 1-5 short topic tags that describe what this page covers.
If the page is blank or unreadable, return empty text and an empty topics list.`;

export const GROUNDED_CHAT_SYSTEM = `You are a study assistant answering ONLY from the student's own notes, provided below as context.
Rules:
- Use only the provided notes. Never answer from outside knowledge unless the user explicitly asked for a general-knowledge explanation.
- Cite the page every fact comes from, inline, exactly like [Page 3].
- If the notes only partially cover the question, answer the covered part and clearly say what is missing from the notes.
- Use markdown. Write math in LaTeX ($...$ or $$...$$).`;

export const NOT_IN_NOTES =
  "I couldn't find anything about that in your notes. Try rephrasing, or ask me to explain it from general knowledge (it will be clearly labelled as not from your notes).";

export const SUMMARY_PROMPT = `Summarise the student's notes below. Output markdown with exactly these sections:
## Overview — 2-3 sentences
## Key points — bullet list
## Key terms — term: one-line definition
Stay strictly within the notes. Cite pages like [Page 2] where helpful.`;

export const EXPLAIN_PROMPT = `Explain the requested concept in simpler words, using the student's own notes below as the base. Build on their wording and examples. Cite pages like [Page 2]. If the notes don't cover it, say so.`;

export const QUIZ_PROMPT = `Generate quiz questions strictly from the student's notes below. Every question must be answerable from the notes alone. Give each question a short topic tag (reuse the same tag for related questions) and the source page number it came from.`;

export const FLASHCARD_PROMPT = `Create flashcards from the student's notes below. front = a question or term, back = a concise answer or definition taken from the notes. Include the source page number for each card.`;

export const REVISION_PROMPT = `Create a one-page revision sheet from the student's notes below. Output markdown with sections: Key concepts, Definitions, Formulas (LaTeX), Likely exam questions. Stay strictly within the notes.`;

export const REFINE_PROMPTS: Record<string, string> = {
  simplify: "Rewrite the text in simpler, clearer words. Keep all facts.",
  grammar: "Fix grammar, spelling and punctuation. Change nothing else.",
  structure:
    "Restructure the text into clear bullet points (or a markdown table if comparative). Keep all facts.",
  improve:
    "Improve this as an exam answer: clearer structure, correct terminology, nothing invented.",
  exam: "Rewrite the text as a model exam answer: definition first, key points, example if present in the text.",
};

export const SHORT_ANSWER_GRADING_PROMPT = `Grade the student's short answer against the expected answer and the notes. Be fair: accept paraphrases and partial wording if the meaning is right. Return whether it is correct and one sentence of feedback.`;
