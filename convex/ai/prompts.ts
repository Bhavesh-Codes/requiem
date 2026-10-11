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

export function groundedInstructions(
  notes: string,
  borderline: boolean,
  guide?: string,
) {
  return `You are a study assistant answering ONLY from the student's own notes below.${guide ? `
${guide}` : ""}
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
## Overview
2-3 sentences.
## Key points
A bullet list. End each bullet with the page it came from, like [Page 2].
## Key terms
A bullet list of **term**: one-line definition, from the notes.
Stay strictly within the notes; never add facts they don't contain. Write math in LaTeX.`;

export const MERGE_SUMMARIES_PROMPT = `Below are summaries of consecutive parts of one notebook. Merge them into a single summary with exactly the same sections (Overview, Key points, Key terms). Remove duplicates, keep every [Page N] citation, add nothing new.`;

export const EXPLAIN_GUIDE = `The student wants a concept explained. Explain it in simpler words than the notes use, building on their own wording and examples: a one-line plain definition first, then the idea step by step, then an example from the notes if there is one. Cite pages like [Page 2].`;

export function quizPrompt(args: {
  count: number;
  types: string[];
  difficulty: string;
  focusTopics?: string[];
}) {
  const kinds = args.types
    .map((t) =>
      t === "mcq"
        ? "multiple choice (exactly 4 options, one correct; set correctOption to its 0-based index)"
        : t === "truefalse"
          ? 'true/false (answer "True" or "False"; options empty)'
          : "short answer (a 1-3 sentence expected answer; options empty)",
    )
    .join("; ");
  return `Write ${args.count} quiz questions strictly from the student's notes below. Every question must be answerable from the notes alone.
Question types to mix: ${kinds}.
Difficulty: ${args.difficulty} (easy = recall of a stated fact; medium = understanding or comparing; hard = applying or combining ideas from the notes).${
    args.focusTopics?.length ? `
Focus mostly on these topics: ${args.focusTopics.join(", ")}.` : ""
  }
For every question give: a short topic tag (reuse the same tag for related questions), sourcePage = the page number shown in the notes label it came from, and a one-sentence explanation of the correct answer citing that page.
For non-multiple-choice questions set correctOption to -1. Do not repeat questions.`;
}

export const GRADING_PROMPT = `Grade each student's short answer against the expected answer and the notes. Be fair: accept paraphrases, synonyms and partial wording when the key idea is right; mark it incorrect when the key idea is missing or wrong. For each answer give correct (true/false) and one short sentence of feedback addressed to the student.`;

export const FLASHCARD_PROMPT = `Create flashcards from the student's notes below. front = a question or term, back = a concise answer or definition taken from the notes. Include the source page number for each card.`;

export const REVISION_PROMPT = `Create a one-page revision sheet from the student's notes below. Output markdown with sections: Key concepts, Definitions, Formulas (LaTeX), Likely exam questions. Stay strictly within the notes.`;

// Refinements land in plain-text boxes on the canvas: no markdown.
const PLAIN = "Return plain text only: no markdown symbols (#, *, **, tables). Use \"• \" for bullets and line breaks between points. Keep formulas as written. Never add facts that aren't in the text.";
export const REFINE_PROMPTS: Record<string, string> = {
  simplify: `Rewrite the text in simpler, clearer words a first-year student would understand. Keep every fact. ${PLAIN}`,
  grammar: `Fix grammar, spelling and punctuation only. Keep the wording, order and meaning otherwise unchanged. ${PLAIN}`,
  structure: `Restructure the text into short, clear bullet points grouped logically. Keep every fact. ${PLAIN}`,
  improve: `Improve the text as a study note: clearer sentences, correct terminology, logical order. Keep every fact. ${PLAIN}`,
  exam: `Rewrite the text as a model exam answer: a one-line definition first, then the key points, then an example if the text has one. Keep every fact. ${PLAIN}`,
};

export const READ_INK_PROMPT = `Transcribe the handwriting in this image exactly as written (plain text, keep line breaks). Do not correct or rephrase it.`;
