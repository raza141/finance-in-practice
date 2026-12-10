import { expect, test } from "vitest";

import { InvoiceMath } from "./InvoiceMath";

test("a recurring copy moves its period one month, ranges too", () => {
  expect(InvoiceMath.nextPeriod("2026-12-10/2027-01-09")).toBe("2027-01-10/2027-02-09");
  expect(InvoiceMath.nextPeriod("2027-02-01/2027-02-28")).toBe("2027-03-01/2027-03-31");
  expect(InvoiceMath.nextPeriod("2026-12")).toBe("2027-01");
});
