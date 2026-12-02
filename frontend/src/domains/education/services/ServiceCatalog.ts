import { siteConfig } from "@/core/config/site";

export interface Service {
  /** Also the in-page anchor, e.g. "#stress-testing". */
  id: string;
  title: string;
  summary: string;
  /** e.g. "AED 100 / hour"; without one the row offers a free diagnostic instead. */
  fee?: string;
}

/** Specialist 1-on-1 tracks on /courses, after the course pages (CFA, FRM and University Finance each have one). */
export class ServiceCatalog {
  private static readonly SERVICES: readonly Service[] = [
    {
      id: "personal-finance",
      title: "Personal finance & portfolio building",
      summary: "Budgeting, saving, investing and building your own portfolio, at home in Abu Dhabi or online.",
      fee: siteConfig.fees.personal,
    },
    {
      id: "automation",
      title: "Financial automation",
      summary: "Replace fragile spreadsheets with tested Python pipelines for data cleaning, reporting and analytics.",
    },
    {
      id: "stress-testing",
      title: "Stress testing & VaR",
      summary: "Parametric, historical and Monte Carlo VaR plus scenario stress tests, built and explained end to end.",
    },
    {
      id: "financial-modeling",
      title: "Financial modeling",
      summary: "Valuation, bond and option pricing models built step by step, with outputs checked against textbook benchmarks.",
    },
  ];

  all(): readonly Service[] {
    return ServiceCatalog.SERVICES;
  }
}
