import {
  InlineText,
  type Paragraph,
} from "@/domains/journal/services/InlineText";
import {
  MockExhibits,
  type ExhibitPart,
} from "@/domains/mocks/services/MockExhibits";

/** A paragraph of text, or a table, chart or figure, in the order written. */
export type NoteBlock =
  | { kind: "p"; p: Paragraph }
  | { kind: "part"; part: Exclude<ExhibitPart, { kind: "text" }> };
export type CalloutTone =
  "note" | "key" | "caveat" | "example" | "question" | "solution" | "book";
export type NoteNode =
  | { kind: "class"; text: string; id: string }
  | { kind: "h3"; text: string; id: string }
  | { kind: "h4"; text: string }
  | { kind: "divider"; text: string }
  | { kind: "callout"; tone: CalloutTone; blocks: NoteBlock[] }
  | { kind: "block"; block: NoteBlock };

// "Class 2" in notes; "Reading 18 · …" in a formula sheet: the top level of the contents.
const CLASS = /^(class\s+\d+|reading\s+\d+\b.*)$/i;
const SUBHEAD = /^(case|step|type|method)\s*\d+\b/i;
const DIVIDER = /^(review|back to the text|additional from class\s*\d+)$/i;
// Bold labels at the start of a paragraph ("**Note 2:** …", "**Imp: …**", "**Q10**"); plain text never counts.
const MARKERS: [CalloutTone, RegExp][] = [
  ["key", /^\*\*\s*(imp(ortant)?\s*:|note[^*]*\(important\))/i],
  ["note", /^\*\*\s*(key\s+)?note(\s*\d+)?\s*:?(\*\*|\s)/i],
  ["caveat", /^\*\*\s*caveat\b/i],
  ["example", /^\*\*\s*(eg|e\.g\.|ex|example)\s*[:.]/i],
  ["solution", /^\*\*\s*(soln|solution)\b/i],
  ["question", /^\*\*\s*(q\d*|ques|question)\s*(\.|:|→|\*\*)/i],
];
// The tutor's pointers to the book's practice ("Pg 254, Q1", "Item set 8", "Try: …"): one quiet row.
const BOOK = /\bpg\.?\s*\d|\bitem set\b|questions from book|^\*\*\s*try\s*:/i;
// Labels the callout already shows, so the text doesn't repeat them ("**Note:** x" → "x"; "**Note: DLOM**" → "**DLOM**").
const LABEL =
  /^\*\*\s*((key\s+)?note(\s*\d+)?|imp(ortant)?|eg|e\.g\.|ex|example|soln|solution|caveat)\s*[:.]?\s*(\*\*)?\s*/i;
const RUNS: readonly CalloutTone[] = ["example", "question", "solution"];

/** How long the notes take to read: 230 words a minute (slower than prose, for the maths), at least a minute. */
const WPM = 230;

/**
 * The tutor's notes as a reading page: "Class N" dividers, headings for the contents, run-in sub-heads (Case, Step), and callouts
 * from the markers he already writes. Note, Key point and Caveat hold their paragraph (and the next block when the label stands
 * alone or ends with ":"); Example, Question and Solution take the working after them (formulas, tables, lines with =, ⇒ or →) and stop at prose.
 */
export class NotesLayout {
  static build(body: string): NoteNode[] {
    const blocks: NoteBlock[] = MockExhibits.parse(body).flatMap(
      (part): NoteBlock[] =>
        part.kind === "text"
          ? InlineText.paragraphs(part.text).map((p) => ({ kind: "p", p }))
          : [{ kind: "part", part }],
    );
    const nodes: NoteNode[] = [];
    let run: Extract<NoteNode, { kind: "callout" }> | null = null;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const line =
        block.kind === "p" && block.p.kind === "p" && block.p.lines.length === 1
          ? block.p.lines[0].trim()
          : null;
      const heading = block.kind === "p" ? InlineText.heading(block.p) : null;
      const tone = line ? NotesLayout.tone(line) : null;
      const structural = (heading && !tone) || tone;
      if (structural) run = null;
      if (tone) {
        const text =
          tone === "book" || tone === "question"
            ? line!
            : NotesLayout.unlabel(line!);
        const own: NoteBlock[] = text
          ? [{ kind: "p", p: { kind: "p", lines: [text] } }]
          : [];
        const callout: Extract<NoteNode, { kind: "callout" }> = {
          kind: "callout",
          tone,
          blocks: own,
        };
        nodes.push(callout);
        // A Solution that is a full sentence is the answer; one that ends pointing on ("**Solution** ⇒") takes the working after it.
        if (
          RUNS.includes(tone) &&
          (tone !== "solution" || !text || /(⇒|→|:|=)\**\s*$/.test(text))
        )
          run = callout;
        else if (
          tone !== "book" &&
          (!text || /:\**$/.test(text) || heading) &&
          blocks[i + 1] &&
          !NotesLayout.isStructural(blocks[i + 1])
        )
          callout.blocks.push(blocks[++i]);
        continue;
      }
      if (heading) {
        if (CLASS.test(heading))
          nodes.push({
            kind: "class",
            text: heading,
            id: InlineText.slug(heading),
          });
        else if (DIVIDER.test(heading))
          nodes.push({ kind: "divider", text: heading });
        else if (SUBHEAD.test(heading))
          nodes.push({ kind: "h4", text: heading });
        else
          nodes.push({
            kind: "h3",
            text: heading,
            id: InlineText.slug(heading),
          });
        continue;
      }
      if (run && NotesLayout.isWorking(block)) run.blocks.push(block);
      else {
        run = null;
        nodes.push({ kind: "block", block });
      }
    }
    return nodes;
  }

  /** The contents: each Class with its headings under it (sub-heads, dividers and callouts stay out). */
  static contents(
    nodes: readonly NoteNode[],
  ): { id: string; text: string; top: boolean }[] {
    const seen = new Set<string>();
    return nodes.flatMap((n) => {
      if ((n.kind !== "class" && n.kind !== "h3") || seen.has(n.id)) return [];
      seen.add(n.id);
      return [{ id: n.id, text: n.text, top: n.kind === "class" }];
    });
  }

  static minutes(body: string): number {
    return Math.max(
      1,
      Math.round(
        InlineText.plain(body.replace(/\$\$[\s\S]*?\$\$/g, " ")).split(" ")
          .length / WPM,
      ),
    );
  }

  static tone(line: string): CalloutTone | null {
    if (BOOK.test(line) && line.length < 220) return "book";
    return MARKERS.find(([, re]) => re.test(line))?.[0] ?? null;
  }

  private static unlabel(line: string): string {
    const m = LABEL.exec(line);
    if (!m) return line;
    const rest = line.slice(m[0].length);
    // "**Note: DLOM**": the bold went on past the label, so it is reopened around what is left.
    return m[5]
      ? rest.trim()
      : rest.replace(/\*\*\s*$/, "").trim()
        ? `**${rest.replace(/\*\*\s*$/, "").trim()}**`
        : "";
  }

  /** A worked example's working: formulas, tables, figures and calculation lines. Prose after it ends the example. */
  private static isWorking(block: NoteBlock): boolean {
    if (block.kind === "part" || block.p.kind === "math") return true;
    const text =
      block.p.kind === "p" ? block.p.lines.join(" ") : block.p.items.join(" ");
    return /[=⇒→]|\\Rightarrow/.test(text);
  }

  private static isStructural(block: NoteBlock): boolean {
    if (block.kind !== "p") return false;
    const line =
      block.p.kind === "p" && block.p.lines.length === 1
        ? block.p.lines[0].trim()
        : null;
    return (
      !!InlineText.heading(block.p) || (!!line && !!NotesLayout.tone(line))
    );
  }
}
