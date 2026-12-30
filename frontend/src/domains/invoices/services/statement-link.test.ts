import { describe, expect, it } from "vitest";

import { StatementLink } from "./StatementLink";

describe("StatementLink", () => {
  const period = {
    clientId: "6f9619ff-8b86-4d01-b42d-00c04fc964ff",
    from: null,
    to: "2026-12-30",
  };
  const token = StatementLink.token(period, "secret", 0);

  it("reads back what it signed, until it expires", () => {
    expect(StatementLink.read(token, "secret", 1)).toEqual(period);
    expect(
      StatementLink.read(token, "secret", StatementLink.MINUTES * 60_000),
    ).toBeNull();
  });

  it("refuses a changed token, another secret or no secret", () => {
    expect(
      StatementLink.read(token.replace("6f9619ff", "7f9619ff"), "secret", 1),
    ).toBeNull();
    expect(StatementLink.read(token, "other", 1)).toBeNull();
    expect(StatementLink.read(token, undefined, 1)).toBeNull();
  });
});
