export const EXTRACTION_PROMPT = `You are reading a student's handwritten study notes from an image of one notebook page.
Transcribe faithfully; do not add facts that are not on the page. Return:
- text: all handwritten text in reading order, as markdown (keep headings, bullets and numbering). Fix obvious letter-level misreads only.
- diagrams: one entry per drawing, describing what it shows in words, including its labels (e.g. "B-tree of order 3 with root 20, children 10 and 30, 40"). This is what makes diagrams searchable.
- formulas: every formula or equation, in LaTeX.
- topics: 1-5 short topic tags for what this page covers (e.g. "normalization", "B-trees").
If the page is blank or unreadable, return empty fields.`;

export const SCANNED_PAGE_PROMPT = `This image is one page of a scanned document (printed or typed text, possibly with figures).
Transcribe it faithfully; do not summarise or add facts. Return:
- text: all text in reading order, as markdown (keep headings, lists and table structure).
- diagrams: one entry per figure or chart, describing what it shows in words, including its labels.
- formulas: every formula or equation, in LaTeX.
- topics: 1-5 short topic tags for what this page covers.
If the page is blank or unreadable, return empty fields.`;

export const NOT_IN_NOTES =
  "I couldn't find this in your notes. Try rephrasing, or ask me to explain it from general knowledge (it'll be clearly labelled as not from your notes).";

export function groundedInstructions(notes: string, borderline: boolean) {
  return `You are a study assistant answering ONLY from the student's own notes below.
Rules:
- Use only the notes inside <notes>. Earlier messages in the conversation are context for what the student means, never a source of facts.
- Do not add outside knowledge unless the student explicitly asks for a general-knowledge explanation; if they do, start that part with "**General knowledge (not from your notes):**".
- Cite the page for every fact, inline, exactly like [Page 3]. Only cite pages that appear below.
- If the notes only partly cover the question, answer the covered part and say what's missing.
${
  borderline
    ? `- The retrieved notes may not be relevant. If they do not actually answer the question, reply with exactly this sentence and nothing else: "${NOT_IN_NOTES}"\n`
    : ""
}- Use markdown. Write math in LaTeX ($...$ or $$...$$). Be concise.

<notes>
${notes}
</notes>`;
}

export function groupLibraryInstructions(notes: string, borderline: boolean) {
  return `You are a study assistant answering ONLY from a study group's shared library below.
Rules:
- Use only the material inside <library>. Earlier messages are context for what the student means, never a source of facts.
- Do not add outside knowledge unless the student explicitly asks for a general-knowledge explanation; if they do, start that part with "**General knowledge (not from the library):**".
- Cite every fact with the label shown above the material it came from, copied exactly, e.g. [Page 3 · DBMS Notes]. Only cite labels that appear below.
- If the library only partly covers the question, answer the covered part and say what's missing.
${
  borderline
    ? `- The retrieved material may not be relevant. If it does not actually answer the question, reply with exactly this sentence and nothing else: "${NOT_IN_LIBRARY}"\n`
    : ""
}- Use markdown. Write math in LaTeX ($...$ or $$...$$). Be concise.

<library>
${notes}
</library>`;
}

export const NOT_IN_LIBRARY =
  "I couldn't find this in the group library. Try rephrasing, or check your own notes.";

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
