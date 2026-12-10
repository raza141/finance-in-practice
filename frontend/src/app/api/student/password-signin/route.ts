import type { NextRequest } from "next/server";

import { RequestGuard } from "@/core/http/RequestGuard";
import { PasswordHasher } from "@/domains/admin/server/PasswordHasher";
import { SlidingWindowRateLimiter } from "@/domains/booking/server/SlidingWindowRateLimiter";
import { StudentAuth } from "@/domains/students/server/StudentAuth";
import { StudentRepository } from "@/domains/students/server/StudentRepository";

const NO_STORE = { "Cache-Control": "no-store" };

// Guessing limits, per IP and per address. ponytail: per warm instance; a shared counter in the database if guessing shows up in logs.
const byIp = new SlidingWindowRateLimiter(20, 15 * 60_000);
const byEmail = new SlidingWindowRateLimiter(8, 15 * 60_000);

function reject(status: number, message: string) {
  return Response.json({ message }, { status, headers: NO_STORE });
}

/** One answer for an unknown email, no password set and a wrong password. */
const WRONG = "Incorrect email or password.";

/** POST /api/student/password-signin  body: { email, password } */
export async function POST(request: NextRequest) {
  if (!RequestGuard.isSameOrigin(request)) return reject(403, "Cross-origin requests are not allowed.");
  const repo = StudentRepository.fromEnv();
  if (!repo) return reject(503, "This is not available right now. Please message us on WhatsApp.");

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return reject(400, "Invalid request.");
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password || email.length > 254 || password.length > PasswordHasher.MAX_LENGTH) return reject(401, WRONG);
  if (!byIp.allow(RequestGuard.clientIp(request)) || !byEmail.allow(email)) return reject(429, "Too many attempts. Please wait a few minutes.");

  try {
    const found = await repo.passwordByEmail(email);
    // Verifies against a dummy hash when there is none, so timing doesn't reveal who is a student.
    if (!(await PasswordHasher.verify(password, found?.hash ?? null)) || !found) return reject(401, WRONG);
    await StudentAuth.startSession(found.id, repo);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    console.error("[password-signin] failed", error);
    return reject(500, "Something went wrong. Please retry shortly.");
  }
}
