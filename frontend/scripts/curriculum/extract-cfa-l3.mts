/**
 * Builds data/CFA/L3/syllabus/cfa-l3-2027.json from CFA Institute's 2027 Level III topic outlines (one PDF per
 * pathway, each repeating the core). Run from frontend/ (needs poppler's pdftotext):
 *
 *   node scripts/curriculum/extract-cfa-l3.mts          # writes the JSON
 *   node scripts/curriculum/extract-cfa-l3.mts --sql | pbcopy   # and prints the upload for the query editor
 *
 * data/ is git-ignored: the LOS are CFA Institute's text and this repo is public. The app reads them from the
 * curricula table (081), never from a file.
 *
 * The outlines print neither reading numbers nor LOS codes, only "□" bullets, so both are ours: readings are
 * numbered core first, then each pathway in PATHWAYS order, LOS lettered a, b, c within a reading. A pathway
 * added later is appended, so saved marks keep their meaning. Anything that doesn't fit throws.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../../../data/CFA/L3/syllabus/", import.meta.url);
const OUT = new URL("cfa-l3-2027.json", ROOT);
const ID = "L3.2027";
const SOURCE = "https://www.cfainstitute.org/programs/cfa-program/candidate-resources/cbok";

/**
 * Subject names are the study log's module names (StudyGoalContract.LEVEL_III_MODULES), so time logged against a
 * module rolls up to its subject. Weights: CFA Institute, "Topic weights as of 2027 curriculum" (SOURCE).
 */
const CORE = [
  { code: "AA", name: "Asset Allocation", weightMin: 15, weightMax: 20 },
  { code: "PC", name: "Portfolio Construction", weightMin: 15, weightMax: 20 },
  { code: "PM", name: "Performance Measurement", weightMin: 5, weightMax: 10 },
  { code: "DRM", name: "Derivatives and Risk Management", weightMin: 10, weightMax: 15 },
  { code: "ETH", name: "Ethical and Professional Standards", weightMin: 10, weightMax: 15 },
];
/** Fixed order: never reorder, only append (it sets reading numbers). Weight: "Choice of Pathway". */
const PATHWAYS = [
  { code: "PMP", name: "Portfolio Management Pathway", file: /portfolio-management-pathway/i, weightMin: 30, weightMax: 35 },
  { code: "PMK", name: "Private Markets Pathway", file: /private-markets-pathway/i, weightMin: 30, weightMax: 35 },
  { code: "PWP", name: "Private Wealth Pathway", file: /private-wealth-pathway/i, weightMin: 30, weightMax: 35 },
];

interface Block {
  subject: string;
  title: string;
  los: string[];
}

class OutlinePdf {
  static readonly ASK = "The candidate should be able to:";

  /** Readings in page order, each under the subject whose banner came before it. Also the raw counts to check against. */
  static parse(pdf: string): { blocks: Block[]; bullets: number; asks: number } {
    const text = execFileSync("pdftotext", ["-layout", pdf, "-"], { encoding: "utf8" });
    const blocks: Block[] = [];
    let subject = "";
    let title: string[] = [];
    let los: string[] | null = null; // the current reading's LOS; null while reading a title
    for (const [i, page] of text.split("\f").entries()) {
      const lines = page.split("\n").filter((l) => l.trim() && !OutlinePdf.furniture(l));
      const banner = lines.findIndex((l) => /Topic Outlines\s*$/.test(l));
      const body = lines.slice(lines.findIndex((l) => l.trim() === "LEARNING OUTCOMES") + 1);
      if (banner >= 0) {
        const end = lines.findIndex((l) => l.trim() === "LEARNING OUTCOMES");
        if (end < 0) throw new Error(`Page ${i + 1}: banner without LEARNING OUTCOMES.`);
        subject = OutlinePdf.join(lines.slice(banner + 1, end).map((l) => l.trim()));
        title = [];
        los = null;
      }
      if (!body.length) continue;
      // Odd and even pages sit at different margins: indent counts from this page's own left edge.
      const base = Math.min(...body.map(OutlinePdf.indent));
      for (const line of body) {
        const t = line.trim();
        if (t === OutlinePdf.ASK) {
          if (!title.length) throw new Error(`Page ${i + 1}: "${t}" without a title.`);
          los = [];
          blocks.push({ subject, title: OutlinePdf.join(title), los });
          title = [];
        } else if (t.startsWith("□")) {
          if (!los) throw new Error(`Page ${i + 1}: LOS before any reading: "${t}"`);
          los.push(t.slice(1).trim());
        } else if (OutlinePdf.indent(line) > base && los?.length) {
          los[los.length - 1] = OutlinePdf.join([los[los.length - 1], t]);
        } else {
          // At the left edge: a reading title (one or more lines), which closes the reading before it.
          if (los?.length) los = null;
          title.push(t);
        }
      }
    }
    if (title.length) throw new Error(`Title with no LOS at the end: "${title.join(" ")}"`);
    return { blocks, bullets: (text.match(/□/g) ?? []).length, asks: text.split(OutlinePdf.ASK).length - 1 };
  }

  /** Page furniture: the copyright line and running heads ("2   Asset Allocation", "Asset Allocation   3"). */
  private static furniture(line: string): boolean {
    const t = line.trim();
    return t.startsWith("©") || /^\d{1,3}\s{4,}\S/.test(t) || /\S\s{4,}\d{1,3}$/.test(t);
  }

  private static indent(line: string): number {
    return line.length - line.trimStart().length;
  }

  /** A line ending in a hyphen after a letter joins without a space ("short-" + "term"); "passive/" too. */
  private static join(parts: string[]): string {
    return parts
      .reduce((acc, p) => (acc === "" ? p : /[a-z][-/]$/.test(acc) ? acc + p : `${acc} ${p}`), "")
      .replace(/\s+/g, " ")
      .trim();
  }
}

class Curriculum2027 {
  static build(files: string[]) {
    const pdfs = PATHWAYS.map((p) => ({ ...p, path: files.find((f) => p.file.test(f)) })).filter((p) => p.path);
    if (!pdfs.length) throw new Error("No pathway outline PDF found.");
    const coreNames = new Set(CORE.map((s) => s.name));
    let core: Block[] | null = null;
    const pathway: Block[] = [];
    for (const p of pdfs) {
      const { blocks, bullets, asks } = OutlinePdf.parse(p.path!);
      if (blocks.length !== asks) throw new Error(`${p.name}: ${blocks.length} readings, ${asks} "${OutlinePdf.ASK}" lines.`);
      const n = blocks.reduce((k, b) => k + b.los.length, 0);
      if (n !== bullets) throw new Error(`${p.name}: ${n} LOS, ${bullets} bullets.`);
      const stray = blocks.find((b) => !coreNames.has(b.subject) && b.subject !== p.name);
      if (stray) throw new Error(`${p.name}: unknown subject "${stray.subject}".`);
      const mine = blocks.filter((b) => coreNames.has(b.subject));
      // Every outline repeats the core; they must agree word for word.
      if (core && JSON.stringify(core) !== JSON.stringify(mine)) throw new Error(`${p.name}: its core differs from the first outline's.`);
      core ??= mine;
      pathway.push(...blocks.filter((b) => b.subject === p.name));
    }
    const code = new Map([...CORE, ...PATHWAYS].map((s) => [s.name, s.code]));
    const readings = [...core!, ...pathway].map((b, i) => {
      if (b.los.length > 26) throw new Error(`${b.title}: ${b.los.length} LOS, more than a–z.`);
      return { n: i + 1, subject: code.get(b.subject)!, title: b.title, los: b.los.map((text, j) => ({ id: `${i + 1}${String.fromCharCode(97 + j)}`, text })) };
    });
    return {
      program: "CFA Level III",
      level: 3,
      year: 2027,
      source: `LOS: CFA Institute's 2027 Level III topic outlines (${pdfs.map((p) => p.name).join(", ")}); reading numbers and LOS letters are ours (the outlines print none). Weights: ${SOURCE}, "Topic weights as of 2027 curriculum".`,
      subjects: [...CORE, ...pdfs].map(({ code, name, weightMin, weightMax }) => ({ code, name, weightMin, weightMax })),
      readings,
    };
  }
}

type Built = ReturnType<typeof Curriculum2027.build>;

/** No LOS cut or merged mid-sentence. */
class CurriculumCheck {
  static readonly VERBS =
    "analyze|appraise|calculate|compare|construct|contrast|critique|demonstrate|describe|determine|discuss|distinguish|evaluate|explain|formulate|identify|interpret|justify|recommend|select";
  static readonly START = new RegExp(`^(${CurriculumCheck.VERBS})\\b`);
  static readonly DANGLING = /(,|-|\b(and|or|the|of|to|a|an|for|in|with|by|from|between|on))$/;
  static readonly INTERIOR = new RegExp(`(?<!\\b(?:and|or|to|that|typically|a|an|the)|[,;])\\s(?:${CurriculumCheck.VERBS})\\b(?! of\\b)`);

  static problems(c: Built): string[] {
    const out: string[] = [];
    const all = c.readings.flatMap((r) => r.los.map((los) => ({ n: r.n, ...los })));
    for (const r of c.readings) if (!r.los.length) out.push(`Reading ${r.n}: no LOS`);
    for (const l of all) {
      if (!CurriculumCheck.START.test(l.text)) out.push(`${l.id}: doesn't open with a command word`);
      if (CurriculumCheck.DANGLING.test(l.text)) out.push(`${l.id}: ends mid-sentence`);
      if (CurriculumCheck.INTERIOR.test(l.text)) out.push(`${l.id}: holds a second LOS`);
    }
    return out;
  }
}

const dir = decodeURIComponent(ROOT.pathname);
const curriculum = Curriculum2027.build(
  readdirSync(dir)
    .filter((f) => f.endsWith(".pdf"))
    .map((f) => dir + f),
);
const problems = CurriculumCheck.problems(curriculum);
if (problems.length) throw new Error(`Not written, ${problems.length} problem(s):\n${problems.join("\n")}`);
writeFileSync(OUT, `${JSON.stringify(curriculum, null, 2)}\n`);
const summary = `${curriculum.readings.length} readings, ${curriculum.readings.reduce((n, r) => n + r.los.length, 0)} LOS → ${decodeURIComponent(OUT.pathname)}`;
if (process.argv.includes("--sql")) {
  const json = JSON.stringify(curriculum);
  if (json.includes("$fip_curriculum$")) throw new Error("Quote tag found in the data.");
  console.log(
    `INSERT INTO curricula (id, data) VALUES ('${ID}', $fip_curriculum$${json}$fip_curriculum$::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now();`,
  );
  console.error(summary);
} else console.log(summary);
// Read back so a bad write fails here, not in the query editor.
JSON.parse(readFileSync(OUT, "utf8"));
