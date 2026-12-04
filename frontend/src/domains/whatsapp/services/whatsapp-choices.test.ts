import { describe, expect, it } from "vitest";

import { WhatsAppChoices } from "./WhatsAppChoices";

describe("WhatsAppChoices", () => {
  it("never mutes payment, intro or the owner's own messages", () => {
    const all = ["study", "booking", "class"];
    for (const kind of ["invoice", "receipt", "overdue", "intro", "number", "manual"] as const) expect(WhatsAppChoices.muted(kind, all)).toBe(false);
  });

  it("mutes only the groups turned off", () => {
    expect(WhatsAppChoices.muted("study", ["study"])).toBe(true);
    expect(WhatsAppChoices.muted("reminder", ["study"])).toBe(false);
    expect(WhatsAppChoices.muted("reminder", ["booking"])).toBe(true);
    expect(WhatsAppChoices.muted("nudge", ["class"])).toBe(true);
  });

  it("reads unticked boxes as muted and ignores unknown values", () => {
    expect(WhatsAppChoices.fromForm(["booking", "hack"])).toEqual(["study", "class"]);
    expect(WhatsAppChoices.kindsOf(["booking"])).toEqual(["booking", "reminder"]);
  });
});
