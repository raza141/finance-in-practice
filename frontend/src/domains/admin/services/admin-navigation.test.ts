import { describe, expect, it } from "vitest";

import { AdminNavigation } from "./AdminNavigation";

describe("AdminNavigation.isActive", () => {
  it("lights only the most specific section", () => {
    expect(AdminNavigation.isActive("/admin/mocks/design", "/admin/mocks/design")).toBe(true);
    expect(AdminNavigation.isActive("/admin/mocks", "/admin/mocks/design")).toBe(false);
    expect(AdminNavigation.isActive("/admin/mocks", "/admin/mocks/2b70")).toBe(true);
    expect(AdminNavigation.isActive("/admin", "/admin/clients")).toBe(false);
    expect(AdminNavigation.isActive("/admin/clients", "/admin/clients/abc")).toBe(true);
  });
});
