import { ChartData, CsvText } from "@/domains/journal/services/ChartData";

/** A run of plain text (the journal's inline markup), a table, a line chart, or a picture, in the order written. */
export type ExhibitPart =
  | { kind: "text"; text: string }
  | { kind: "figure"; name: string; src: string; alt?: string }
  | { kind: "table"; title: string; header: string[]; rows: string[][] }
  | { kind: "chart"; title: string; header: string[]; rows: string[][]; csv: string };

/** "Table: …", "Exhibit 2: …" or "Chart: …" on the line just above the rows. */
const TITLE = /^\s*(table|chart|exhibit[^:|]{0,20}):\s*(.*)$/i;
const ROW = /^\s*\|/;
const RULE = /^\s*\|?[\s:|-]*-{2,}[\s:|-]*$/;
/** "Figure: M1-Q13-fig1.png" on its own line: a picture from public/mock-figures (a tree diagram, say). */
const FIGURE = /^\s*figure:\s*(\S+)\s*$/i;
/** "Figure: notes-figures/x.svg Alt text": an image name, then the words a screen reader says for it. */
const FIGURE_ALT = /^\s*figure:\s*(\S+\.(?:png|jpe?g|webp|svg))\s+(.+?)\s*$/i;
/** A file in public/mock-figures, or "notes-figures/…" for a reading's class notes (which may be SVG). */
const FIGURE_NAME = /^(notes-figures\/)?[\w-][\w.-]*\.(png|jpe?g|webp|svg)$/i;

/**
 * Exhibits inside a mock's vignette, question or explanation, written as pipe rows so they
 * survive one Excel cell (Alt+Enter between lines) and a CSV upload:
 *
 *   Exhibit 1: Delta Corp income statement     Chart: Spot rate curve
 *   | AED m | 2025 | 2024 |                     | Maturity (years) | Spot rate (%) |
 *   | Revenue | 840 | 790 |                     | 1 | 3.20 |
 *
 * The first row is the header; a |---| rule is optional. "Chart:" draws the rows as a line
 * chart (first column across, every other column a line), e.g. a term structure.
 * "Figure: M1-Q13-fig1.png" on its own line shows that file from public/mock-figures. Pure.
 */
export class MockExhibits {
  static readonly MAX_ROWS = 40;
  static readonly MAX_COLUMNS = 10;
  /** Lines on one chart: the first three palette slots stay apart for colour-blind readers. */
  static readonly MAX_LINES = 3;
  static readonly FIGURE_DIR = "/mock-figures";

  static parse(text: string): ExhibitPart[] {
    const parts: ExhibitPart[] = [];
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    let plain: string[] = [];
    const flush = () => {
      const t = plain.join("\n").trim();
      if (t) parts.push({ kind: "text", text: t });
      plain = [];
    };
    for (let i = 0; i < lines.length; i++) {
      const figure = FIGURE.exec(lines[i]) ?? FIGURE_ALT.exec(lines[i]);
      if (figure) {
        flush();
        const notes = /^notes-figures\/(.+)$/.exec(figure[1]);
        parts.push({ kind: "figure", name: figure[1], src: notes ? `/notes-figures/${encodeURIComponent(notes[1])}` : `${MockExhibits.FIGURE_DIR}/${encodeURIComponent(figure[1])}`,
          ...(figure[2] && { alt: figure[2] }),
        });
        continue;
      }
      if (!ROW.test(lines[i])) {
        // A title line only counts when rows follow it.
        if (!(TITLE.test(lines[i]) && ROW.test(lines[i + 1] ?? ""))) plain.push(lines[i]);
        continue;
      }
      const titled = TITLE.exec(lines[i - 1] ?? "");
      const block: string[] = [];
      while (i < lines.length && ROW.test(lines[i])) block.push(lines[i++]);
      i--;
      flush();
      const [header = [], ...rows] = block.filter((l) => !RULE.test(l)).map(MockExhibits.cells);
      const chart = titled?.[1].toLowerCase() === "chart";
      const title = titled ? (chart || titled[1].toLowerCase() === "table" ? titled[2].trim() : `${titled[1].trim()}: ${titled[2].trim()}`) : "";
      parts.push(chart ? { kind: "chart", title, header, rows, csv: CsvText.stringify([header, ...rows]) } : { kind: "table", title, header, rows });
    }
    flush();
    return parts;
  }

  /** What's wrong with the exhibits in one field, for the upload's row errors (empty: fine). */
  static problems(text: string, field: string): string[] {
    if (!text.includes("|") && !/figure:/i.test(text)) return [];
    return MockExhibits.parse(text).flatMap((p): string[] => {
      if (p.kind === "text") return [];
      if (p.kind === "figure") return FIGURE_NAME.test(p.name) ? [] : [`${field} figure "${p.name}" must be a file name ending .png, .jpg, .webp or .svg`];
      const name = `${field} ${p.kind}${p.title ? ` "${p.title}"` : ""}`;
      if (p.rows.length === 0) return [`${name} has a header but no rows`];
      if (p.rows.length > MockExhibits.MAX_ROWS) return [`${name} has over ${MockExhibits.MAX_ROWS} rows`];
      if (p.header.length > MockExhibits.MAX_COLUMNS) return [`${name} has over ${MockExhibits.MAX_COLUMNS} columns`];
      const bad = p.rows.findIndex((r) => r.length !== p.header.length);
      if (bad >= 0) return [`${name} row ${bad + 1} has ${p.rows[bad].length} cells, the header has ${p.header.length}`];
      if (p.kind === "chart") {
        const parsed = ChartData.parse(p.csv);
        if (!parsed.ok) return [`${name}: ${parsed.error}`];
        if (parsed.chart.series.length > MockExhibits.MAX_LINES) return [`${name} has over ${MockExhibits.MAX_LINES} lines`];
      }
      return [];
    });
  }

  private static cells(line: string): string[] {
    return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  }
}
