import { expect, test } from "vitest";

import type { Agreement } from "../types";
import { LinePricing } from "./LinePricing";

const agreement = {
  id: "a1",
  clientId: "c1",
  serviceId: "s1",
  serviceName: "CFA Level II Coaching",
  unit: "month",
  currency: "AED",
  rateMinor: 300_000,
  startsOn: "2026-12-10",
  endsOn: "2027-05-20",
  archivedAt: null,
} as unknown as Agreement;
const service = { id: "s1", code: "CF002", units: ["month"], prices: [] };
const TODAY = "2026-12-10";

test("a new invoice starts with the agreement month, and saving keeps it priced by the agreement", () => {
  const filled = LinePricing.agreementLines([agreement], "c1", TODAY)!;
  expect(filled.items).toMatchObject([{ period: "2026-12-10/2027-01-09", unitMinor: 300_000 }]);
  const saved = LinePricing.verify(filled.items, [service] as never, [agreement], { clientId: "c1", currency: "AED", today: TODAY });
  expect(saved).toMatchObject([{ code: "CF002", pricingSource: "agreement", agreementId: "a1" }]);
});

test("not started: its first month; two for one service, an ended one or another client's: no line", () => {
  expect(LinePricing.agreementLines([agreement], "c1", "2026-12-01")!.items[0].period).toBe("2026-12-10/2027-01-09");
  expect(LinePricing.agreementLines([agreement, { ...agreement, id: "a2" }], "c1", TODAY)).toBeNull();
  expect(LinePricing.agreementLines([agreement], "c1", "2027-05-21")).toBeNull();
  expect(LinePricing.agreementLines([agreement], "c2", TODAY)).toBeNull();
});

test("days left over after full months are charged by days, on a new invoice, the recurring copy and on save", () => {
  const may = LinePricing.agreementLines([agreement], "c1", "2027-05-10")!;
  expect(may.items).toMatchObject([{ period: "2027-05-10/2027-05-20", unitMinor: 106_452, detail: "11 of 31 days at AED 3,000.00 a month" }]);
  expect(may.recurring).toBe(false);
  expect(LinePricing.verify(may.items, [service] as never, [agreement], { clientId: "c1", currency: "AED", today: TODAY })).toMatchObject([
    { pricingSource: "agreement" },
  ]);

  const april = LinePricing.agreementLines([agreement], "c1", "2027-04-10")!;
  expect(april.recurring).toBe(true);
  expect(LinePricing.nextAgreementLine(april.items[0], [agreement])).toMatchObject({ line: may.items[0], more: false });
  expect(LinePricing.nextAgreementLine(may.items[0], [agreement])).toBeNull();

  // A single month ending a little early is still one whole month.
  const short = { ...agreement, startsOn: "2026-10-17", endsOn: "2026-11-14" };
  expect(LinePricing.agreementLines([short], "c1", "2026-10-17")!.items[0].unitMinor).toBe(300_000);
});
