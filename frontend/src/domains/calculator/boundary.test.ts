import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

// The calculator is a self-contained app: its engine stays pure, and the rest of the site only enters through index.ts.
const SRC = join(__dirname, "..", "..");
const HERE = __dirname;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
const imports = (file: string) => [...readFileSync(file, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);

describe("calculator app boundary", () => {
  it("services import nothing but each other (no React, no site code)", () => {
    for (const file of files(join(HERE, "services")).filter((f) => !f.endsWith(".test.ts"))) {
      for (const spec of imports(file)) expect(spec, relative(SRC, file)).toMatch(/^\.\.?\//);
    }
  });

  it("code outside the app imports it only through @/domains/calculator", () => {
    for (const file of files(SRC).filter((f) => !f.startsWith(HERE))) {
      for (const spec of imports(file)) {
        if (spec.startsWith("@/domains/calculator")) expect(spec, relative(SRC, file)).toBe("@/domains/calculator");
      }
    }
  });
});
