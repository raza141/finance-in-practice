/**
 * Builds data/CFA/L2/syllabus/cfa-l2-2027.json from the 2026 LOS change list (PDF) and the subject/title seed
 * (JSON) beside it. Run from frontend/ (needs poppler's pdftotext):
 *
 *   node scripts/curriculum/extract-cfa-l2.mts          # writes the JSON
 *   node scripts/curriculum/extract-cfa-l2.mts --sql | pbcopy   # and prints the upload for the query editor
 *
 * data/ is git-ignored: the LOS are CFA Institute's text and this repo is public. The app reads them from the
 * curricula table (081), never from a file.
 *
 * The PDF prints each LOS code at the vertical middle of its statement's lines, so a statement is the run of
 * lines whose mean y is the code's y. Splitting that way, not on line breaks, is what keeps wrapped lines with
 * their own LOS. Anything that doesn't fit throws: nothing is guessed.
 *
 * 2027: readings 1–39 carry 2026's LOS unchanged; Ethics is 40, the seven Standards 41–47 (no LOS until CFA
 * Institute's 2027 outline is in: TODO_OFFICIAL_2027_LOS) and 48 (2026's reading 42, LOS renumbered).
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../../data/CFA/L2/syllabus/", import.meta.url);
const PDF = new URL("CFA Level 2 Changes 2026.pdf", ROOT);
const SEED = new URL("cfa_level2_curriculum_2025_2026_2027.json", ROOT);
const OUT = new URL("cfa-l2-2027.json", ROOT);
const ID = "L2.2027";

/** Column bands on the LOS pages, in PDF points. */
const TEXT_X = [140, 445];
const TEXT_LEFT = 150; // a statement line starts at x ≈ 143; centred subject headings start further right
const CODE_2026_X = [445, 480];
const CODE_2025_X = [485, 520];
const BODY_Y = [45, 800];
const CENTRE_TOLERANCE = 2.5;
const CODE = /^(\d{1,2})([a-z])$/;

interface Word {
  x: number;
  y: number;
  text: string;
}
interface Los {
  reading: number;
  letter: string;
  deleted: boolean;
  text: string;
}

class LosPdf {
  static words(pdf: string): Word[][] {
    const html = execFileSync("pdftotext", ["-bbox", pdf, "-"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const unescape = (s: string) =>
      s
        .replace(/&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
    return html
      .split("<page")
      .slice(1)
      .map((page) =>
        [...page.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), text: unescape(m[3]) })),
      );
  }

  static los(pages: Word[][]): Los[] {
    const first = pages.findIndex((words) => words.some((w) => w.text === "WISE") && words.some((w) => w.text === "Outcome"));
    if (first < 0) throw new Error("No LOS WISE CHANGES page found.");
    return pages.slice(first).flatMap((words, i) => LosPdf.page(words, first + i + 1));
  }

  private static page(all: Word[], pageNo: number): Los[] {
    const inside = (v: number, [lo, hi]: number[]) => v >= lo && v < hi;
    const words = all.filter((w) => inside(w.y, BODY_Y));

    const rows = new Map<number, Word[]>();
    for (const w of words.filter((w) => inside(w.x, TEXT_X))) {
      const key = Math.round(w.y * 2) / 2;
      rows.set(key, [...(rows.get(key) ?? []), w]);
    }
    const lines = [...rows.entries()]
      .map(([y, ws]) => ({ y, words: ws.sort((a, b) => a.x - b.x) }))
      .filter((l) => l.words[0].x < TEXT_LEFT)
      .sort((a, b) => a.y - b.y)
      .map((l) => ({ y: l.y, text: l.words.map((w) => w.text).join(" ") }));

    const codesIn = (band: number[]) => words.filter((w) => inside(w.x, band) && CODE.test(w.text));
    const old = codesIn(CODE_2025_X);
    const codes = codesIn(CODE_2026_X).map((w) => ({ y: w.y, code: w.text, deleted: false }));
    for (const w of old) if (!codes.some((c) => Math.abs(c.y - w.y) < 1)) codes.push({ y: w.y, code: w.text, deleted: true });
    codes.sort((a, b) => a.y - b.y);

    const out: Los[] = [];
    let next = 0;
    for (const c of codes) {
      let end = next;
      let sum = 0;
      for (; end < lines.length; end++) {
        sum += lines[end].y;
        if (Math.abs(sum / (end - next + 1) - c.y) < CENTRE_TOLERANCE) break;
      }
      if (end === lines.length) throw new Error(`Page ${pageNo}: no lines centre on LOS ${c.code} (y ${c.y}).`);
      const [, reading, letter] = CODE.exec(c.code)!;
      out.push({ reading: Number(reading), letter, deleted: c.deleted, text: LosPdf.join(lines.slice(next, end + 1).map((l) => l.text)) });
      next = end + 1;
    }
    if (next !== lines.length) throw new Error(`Page ${pageNo}: ${lines.length - next} line(s) after the last LOS: "${lines[next].text}"`);
    return out;
  }

  /** Lines into one statement; a line ending in a hyphen joins without a space (two-period-ahead). */
  private static join(lines: string[]): string {
    return lines
      .reduce((acc, line) => (acc === "" ? line : acc.endsWith("-") ? acc + line : `${acc} ${line}`), "")
      .replace(/\s+/g, " ")
      .trim();
  }
}

interface Seed {
  subjects: { id: number; code: string; name_2027: string; weight_min: number; weight_max: number }[];
  readings: { reading_number_2026: number; subject_id: number; title: string; los_count_2026: number }[];
  ethics_2027_modules: { reading_number_2027: number; subject_id: number; title: string; source_2026_reading: number }[];
}

class Curriculum2027 {
  static build(los: Los[], seed: Seed) {
    const live = los.filter((l) => !l.deleted);
    const subjectCode = new Map(seed.subjects.map((s) => [s.id, s.code]));
    const losOf = (from: number, as: number) => live.filter((l) => l.reading === from).map((l) => ({ id: `${as}${l.letter}`, text: l.text }));

    for (const r of seed.readings) {
      const n = losOf(r.reading_number_2026, r.reading_number_2026).length;
      if (n !== r.los_count_2026) throw new Error(`Reading ${r.reading_number_2026}: ${n} LOS in the PDF, ${r.los_count_2026} expected.`);
    }

    const carried = seed.readings
      .filter((r) => r.reading_number_2026 <= 40)
      .map((r) => ({
        n: r.reading_number_2026,
        subject: subjectCode.get(r.subject_id)!,
        title: r.title,
        los: losOf(r.reading_number_2026, r.reading_number_2026),
      }));
    const ethics = seed.ethics_2027_modules
      .filter((m) => m.reading_number_2027 > 40)
      .map((m) =>
        m.source_2026_reading === 41
          ? { n: m.reading_number_2027, subject: subjectCode.get(m.subject_id)!, title: m.title, todo: "TODO_OFFICIAL_2027_LOS", los: [] }
          : {
              n: m.reading_number_2027,
              subject: subjectCode.get(m.subject_id)!,
              title: m.title,
              from2026: m.source_2026_reading,
              los: losOf(m.source_2026_reading, m.reading_number_2027),
            },
      );

    return {
      program: "CFA Level II",
      year: 2027,
      source:
        "LOS text: 2026 LOS change list (PDF), carried to 2027 for readings 1–40 and 48. Subject names, 2027 numbering, the Ethics split and weights: seed JSON, not yet checked against CFA Institute's 2027 outline.",
      subjects: seed.subjects.map((s) => ({ code: s.code, name: s.name_2027, weightMin: s.weight_min, weightMax: s.weight_max })),
      readings: [...carried, ...ethics].sort((a, b) => a.n - b.n),
    };
  }
}

type Built = ReturnType<typeof Curriculum2027.build>;

/** The checks the data must pass before it's written: shape, counts, and no LOS cut or merged mid-sentence. */
class CurriculumCheck {
  static readonly VERBS =
    "analyze|calculate|compare|contrast|define|demonstrate|describe|determine|discuss|estimate|evaluate|explain|formulate|identify|interpret|justify|recommend";
  /** CFA LOS open with a command word. One that doesn't was cut from the end of the one before it. */
  static readonly START = new RegExp(`^(${CurriculumCheck.VERBS})\\b`);
  /** A statement ending on one of these ran on into the next LOS. */
  static readonly DANGLING = /(,|-|\b(and|or|the|of|to|a|an|for|in|with|by|from|between|on))$/;
  /**
   * A command word inside a statement, not joined by "and", "or", "to", "that", an article or a comma: the next
   * LOS's opening glued on. Over the original seed JSON this flags its 17 merged statements; over this data, none.
   */
  static readonly INTERIOR = new RegExp(`(?<!\\b(?:and|or|to|that|a|an|the)|,)\\s(?:${CurriculumCheck.VERBS})\\b(?! of\\b)`);

  static problems(c: Built): string[] {
    const out: string[] = [];
    const all = c.readings.flatMap((r) => r.los.map((los) => ({ n: r.n, ...los })));
    if (c.subjects.length !== 10) out.push(`${c.subjects.length} subjects, 10 expected`);
    if (c.readings.map((r) => r.n).join() !== Array.from({ length: 48 }, (_, i) => i + 1).join()) out.push("readings aren't numbered 1 to 48");
    if (all.length !== 368) out.push(`${all.length} LOS, 368 expected (2026's 370 less Reading 41's two)`);
    const todo = c.readings.filter((r) => "todo" in r).map((r) => r.n);
    if (todo.join() !== "41,42,43,44,45,46,47") out.push(`TODO readings are ${todo.join()}, 41–47 expected`);
    const ids = all.map((l) => l.id);
    if (new Set(ids).size !== ids.length) out.push("duplicate LOS codes");
    for (const l of all) {
      if (!new RegExp(`^${l.n}[a-z]$`).test(l.id)) out.push(`${l.id}: code not under reading ${l.n}`);
      if (!CurriculumCheck.START.test(l.text)) out.push(`${l.id}: doesn't open with a command word`);
      if (CurriculumCheck.DANGLING.test(l.text)) out.push(`${l.id}: ends mid-sentence`);
      if (CurriculumCheck.INTERIOR.test(l.text)) out.push(`${l.id}: holds a second LOS`);
    }
    return out;
  }
}

const seed = JSON.parse(readFileSync(SEED, "utf8")) as Seed;
const los = LosPdf.los(LosPdf.words(decodeURIComponent(PDF.pathname)));
const curriculum = Curriculum2027.build(los, seed);
const problems = CurriculumCheck.problems(curriculum);
if (problems.length) throw new Error(`Not written, ${problems.length} problem(s):\n${problems.join("\n")}`);
writeFileSync(OUT, `${JSON.stringify(curriculum, null, 2)}\n`);
const summary = `${curriculum.readings.length} readings, ${curriculum.readings.reduce((n, r) => n + r.los.length, 0)} LOS → ${decodeURIComponent(OUT.pathname)}`;
if (process.argv.includes("--sql")) {
  // Dollar quoting keeps the JSON's quotes intact; the tag can't occur in the text.
  const json = JSON.stringify(curriculum);
  if (json.includes("$fip_curriculum$")) throw new Error("Quote tag found in the data.");
  console.log(
    `INSERT INTO curricula (id, data) VALUES ('${ID}', $fip_curriculum$${json}$fip_curriculum$::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now();`,
  );
  console.error(summary);
} else console.log(summary);
