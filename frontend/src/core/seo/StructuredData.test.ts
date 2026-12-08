import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { StructuredData } from "@/core/seo/StructuredData";
import { ArticleContract } from "@/domains/journal/services/ArticleContract";

describe("StructuredData.article", () => {
  it("marks up the article's visible FAQ as an FAQPage", () => {
    const raw = JSON.parse(readFileSync("scripts/db/seeds/articles/personal-finance-budgeting-classes-uae.json", "utf8"));
    const doc = ArticleContract.normalize(raw);
    const graph = StructuredData.article({ id: "1", doc, authorName: "A", datePublished: "2026-12-04", dateModified: "2026-12-04" });
    const json = JSON.parse(StructuredData.serialize(graph));
    const faq = json["@graph"].find((n: { "@type": string }) => n["@type"] === "FAQPage");
    expect(faq["@context"]).toBeUndefined();
    expect(faq.mainEntity[0].name).toBe("Are there budgeting classes near me in Abu Dhabi or Dubai?");
  });
});

describe("IndexNow.body", () => {
  it("only submits our own URLs, with the public key file", async () => {
    const { IndexNow } = await import("@/core/seo/IndexNow");
    const body = IndexNow.body(["https://financeinpractice.me/journal/x", "https://evil.example/y"]);
    expect(body.urlList).toEqual(["https://financeinpractice.me/journal/x"]);
    expect(readFileSync(`public/${IndexNow.KEY}.txt`, "utf8")).toBe(IndexNow.KEY);
  });
});

describe("StructuredData.article datasets", () => {
  it("turns our own CSV source into a Dataset, and ignores other sources", () => {
    const raw = JSON.parse(readFileSync("scripts/db/seeds/articles/personal-finance-budgeting-classes-uae.json", "utf8"));
    raw.sources.push({ id: "d", title: "Mock results by topic", publisher: "FIP", url: "https://financeinpractice.me/journal/data/x.csv", accessedAt: "2026-12-04", citation: "" });
    const doc = ArticleContract.normalize(raw);
    const json = StructuredData.article({ id: "1", doc, authorName: "A", datePublished: "2026-12-04", dateModified: "2026-12-04" }) as { "@graph": Record<string, unknown>[] };
    const sets = json["@graph"].filter((n) => n["@type"] === "Dataset");
    expect(sets).toHaveLength(1);
    expect(sets[0].distribution).toEqual({ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: "https://financeinpractice.me/journal/data/x.csv" });
  });
});

describe("StructuredData.webApplication", () => {
  it("marks the calculator as a free finance app from a typed provider", () => {
    const app = StructuredData.webApplication({ name: "Calc", path: "/financial-calculator", description: "d", features: ["TVM"] });
    expect(app).toMatchObject({ "@type": "WebApplication", applicationCategory: "FinanceApplication", isAccessibleForFree: true, url: "https://financeinpractice.me/financial-calculator" });
    expect(app.provider).toMatchObject({ "@type": "Organization", "@id": StructuredData.ORG_ID });
  });
});
