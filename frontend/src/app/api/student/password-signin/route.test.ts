import { expect, test, vi } from "vitest";
import type { NextRequest } from "next/server";

import { PasswordHasher } from "@/domains/admin/server/PasswordHasher";

const { passwordByEmail, startSession } = vi.hoisted(() => ({ passwordByEmail: vi.fn(), startSession: vi.fn() }));
vi.mock("@/core/http/RequestGuard", () => ({ RequestGuard: { isSameOrigin: () => true, clientIp: () => "1.1.1.1" } }));
vi.mock("@/domains/students/server/StudentRepository", () => ({ StudentRepository: { fromEnv: () => ({ passwordByEmail }) } }));
vi.mock("@/domains/students/server/StudentAuth", () => ({ StudentAuth: { startSession } }));

import { POST } from "./route";

const post = (email: string, password: string) => POST({ json: async () => ({ email, password }) } as unknown as NextRequest);

test("only the right password signs in, and every failure reads the same", async () => {
  const hash = await PasswordHasher.hash("correct horse battery");
  passwordByEmail.mockImplementation(async (email: string) => (email === "a@b.co" ? { id: "1", hash } : null));

  const wrong = await post("a@b.co", "wrong password!");
  const unknown = await post("x@b.co", "correct horse battery");
  expect([wrong.status, unknown.status]).toEqual([401, 401]);
  expect(await wrong.json()).toEqual(await unknown.json());
  expect(startSession).not.toHaveBeenCalled();

  expect((await post(" A@B.co ", "correct horse battery")).status).toBe(200);
  expect(startSession).toHaveBeenCalledWith("1", expect.anything());
});
