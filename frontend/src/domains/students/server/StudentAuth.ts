import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { PortalCache } from "@/core/cache/PortalCache";
import { PasswordHasher } from "@/domains/admin/server/PasswordHasher";
import { SessionToken } from "@/domains/admin/server/SessionToken";

import type { Student } from "../types";
import { StudentRepository } from "./StudentRepository";

/**
 * Student sessions: same opaque-token scheme as the admin (SessionToken), but
 * a separate cookie and table, so a student session can never open /admin.
 */
export class StudentAuth {
  static readonly COOKIE = "fip_student_session";
  static readonly TTL_MS = 30 * 24 * 60 * 60 * 1000;

  /** Once per request: a layout and its page both ask without a second lookup. */
  static readonly current = cache(async (): Promise<Student | null> => {
    const token = (await cookies()).get(StudentAuth.COOKIE)?.value;
    if (!SessionToken.isWellFormed(token)) return null;
    const repo = StudentRepository.fromEnv();
    const hash = SessionToken.hash(token);
    return repo ? PortalCache.session(hash, () => repo.studentBySession(hash)) : null;
  });

  static async startSession(clientId: string, repo: StudentRepository): Promise<void> {
    const token = SessionToken.generate();
    const expires = new Date(Date.now() + StudentAuth.TTL_MS);
    await repo.createSession(clientId, SessionToken.hash(token), expires);
    (await cookies()).set(StudentAuth.COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      // Lax: the sign-in ends with a redirect chain from Google.
      sameSite: "lax",
      path: "/",
      expires,
    });
  }

  /**
   * The signed-in student sets or changes their password.
   * ponytail: the session alone is enough (no current password): an emailed link already gives a full session, so it doubles as "forgot password".
   */
  static async setPassword(clientId: string, password: string): Promise<boolean> {
    const token = (await cookies()).get(StudentAuth.COOKIE)?.value;
    const repo = StudentRepository.fromEnv();
    if (!repo || !SessionToken.isWellFormed(token)) return false;
    await repo.setPassword(clientId, await PasswordHasher.hash(password), SessionToken.hash(token));
    return true;
  }

  static async logout(): Promise<void> {
    const store = await cookies();
    const token = store.get(StudentAuth.COOKIE)?.value;
    if (SessionToken.isWellFormed(token)) {
      const hash = SessionToken.hash(token);
      await StudentRepository.fromEnv()?.deleteSession(hash);
      PortalCache.forgetSessions([hash]);
    }
    store.delete({ name: StudentAuth.COOKIE, path: "/" });
  }
}
