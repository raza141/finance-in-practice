import { describe, expect, it } from "vitest";

import { RegistrationContract } from "./RegistrationContract";

const COURSES = ["CFA Level I", "FRM Part I"];
const VALID = { name: " Ali  Kenan ", email: "Ali.Kenan@Gmail.com", phone: "+971 50 123 4567", course: "CFA Level I", acceptTerms: "yes" };

describe("RegistrationContract", () => {
  it("normalises a valid sign-up", () => {
    expect(RegistrationContract.parse(VALID, COURSES)).toEqual({
      ok: true,
      spam: false,
      value: { name: "Ali Kenan", email: "ali.kenan@gmail.com", phone: "+971 50 123 4567", course: "CFA Level I", batch: "", packageId: null },
    });
    const other = RegistrationContract.parse({ ...VALID, course: "Other", topic: "AP Statistics" }, COURSES);
    expect(other.ok && other.value.course).toBe("Other: AP Statistics");
    const consultancy = RegistrationContract.parse({ ...VALID, course: "Business consultancy" }, COURSES);
    expect(consultancy.ok && consultancy.value.course).toBe("Business consultancy");
  });

  it("requires an offered sitting, or Not sure yet, for an exam course", () => {
    const batches = { "CFA Level I": ["Nov 2026", "Feb 2027"] };
    const pick = (batch: string) => RegistrationContract.parse({ ...VALID, batch }, COURSES, batches);
    expect(pick("Feb 2027")).toMatchObject({ ok: true, value: { batch: "Feb 2027" } });
    expect(pick("Not sure yet")).toMatchObject({ ok: true, value: { batch: "Not sure yet" } });
    expect(pick("").ok).toBe(false);
    expect(pick("May 2031").ok).toBe(false);
    // Not an exam course: any sent batch is dropped.
    expect(RegistrationContract.parse({ ...VALID, course: "FRM Part I", batch: "x" }, COURSES, batches)).toMatchObject({ ok: true, value: { batch: "" } });
  });

  it.each([
    ["a course that isn't published", { course: "Academic Mentorship Program" }],
    ["Other without a topic", { course: "Other", topic: "" }],
    ["a bad email", { email: "ali@" }],
    ["a short phone", { phone: "12345" }],
    ["letters in the phone", { phone: "+971 call me" }],
    ["no name", { name: " " }],
    ["the terms unticked", { acceptTerms: "" }],
  ])("refuses %s", (_, patch) => {
    expect(RegistrationContract.parse({ ...VALID, ...patch }, COURSES).ok).toBe(false);
  });

  it("requires a package the course offers: exam, university, or only Custom", () => {
    const batches = { "CFA Level I": ["Nov 2026"] };
    const packages = [
      { id: "p12", priceMinor: 150000, audience: "exam" as const },
      { id: "custom", priceMinor: null, audience: "exam" as const },
      { id: "uni", priceMinor: 10000, audience: "university" as const },
    ];
    const groups = { "CFA Level I": "exam" as const, "FRM Part I": "other" as const };
    const parse = (patch: object) => RegistrationContract.parse({ ...VALID, batch: "Nov 2026", ...patch }, COURSES, batches, packages, groups);
    expect(parse({ package: "p12" })).toMatchObject({ ok: true, value: { packageId: "p12" } });
    expect(parse({ package: "" }).ok).toBe(false);
    expect(parse({ package: "uni" }).ok).toBe(false);
    expect(parse({ course: "FRM Part I", package: "p12" }).ok).toBe(false);
    expect(parse({ course: "FRM Part I", package: "custom" })).toMatchObject({ ok: true, value: { packageId: "custom" } });
    // CFA Level III has no course page yet: joinable, with only Custom on offer.
    expect(parse({ course: "CFA Level III", package: "p12" }).ok).toBe(false);
    expect(parse({ course: "CFA Level III", package: "custom" })).toMatchObject({ ok: true, value: { course: "CFA Level III", batch: "", packageId: "custom" } });
    expect(parse({ course: "Other", topic: "Corporate finance", package: "uni" })).toMatchObject({ ok: true, value: { packageId: "uni" } });
  });

  it("flags the honeypot without failing", () => {
    expect(RegistrationContract.parse({ ...VALID, website: "spam.example" }, COURSES)).toMatchObject({ ok: true, spam: true });
  });
});
