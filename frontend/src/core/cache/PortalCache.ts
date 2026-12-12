import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";

/**
 * Lets the student portal skip the database when a page is opened again. Neon bills the time it is awake, so a page that
 * makes no query at all is what saves quota, not fewer queries. Each entry is cleared the moment its data changes:
 * shared study content by the owner's edits, a student's own reads by their writes, a session by signing out. Values go
 * through JSON: cache plain rows, build objects after.
 */
export class PortalCache {
  static readonly CONTENT = "portal-content";
  /** Content released by SQL in Neon (nothing in the app clears it) shows within the hour. */
  private static readonly CONTENT_SECONDS = 3600;
  /** How late a course the owner takes away, or an expired session, can still open pages. */
  private static readonly SESSION_SECONDS = 300;
  /** A student's own reads; their writes clear them, this only catches writes made outside the app. */
  private static readonly STUDENT_SECONDS = 3600;

  /** Shared study content; the arguments are part of the key. */
  static content<A extends unknown[], R>(name: string, load: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
    return unstable_cache(load, ["portal-content", name], { revalidate: PortalCache.CONTENT_SECONDS, tags: [PortalCache.CONTENT] });
  }

  /** One student's read; `name` must carry every other input (a reading id, a level). */
  static student<R>(clientId: string, name: string, load: () => Promise<R>): Promise<R> {
    const tag = PortalCache.studentTag(clientId);
    return unstable_cache(load, [tag, name], { revalidate: PortalCache.STUDENT_SECONDS, tags: [tag] })();
  }

  /** The signed-in student behind a session token hash. */
  static session<R>(tokenHash: string, load: () => Promise<R>): Promise<R> {
    const tag = PortalCache.sessionTag(tokenHash);
    return unstable_cache(load, [tag], { revalidate: PortalCache.SESSION_SECONDS, tags: [tag] })();
  }

  static forgetContent(): void {
    PortalCache.clear(PortalCache.CONTENT);
  }

  static forgetStudent(clientId: string): void {
    PortalCache.clear(PortalCache.studentTag(clientId));
  }

  static forgetSessions(tokenHashes: readonly string[]): void {
    for (const h of tokenHashes) PortalCache.clear(PortalCache.sessionTag(h));
  }

  private static studentTag(clientId: string): string {
    return `portal-student-${clientId}`;
  }

  private static sessionTag(tokenHash: string): string {
    return `portal-session-${tokenHash}`;
  }

  /**
   * ponytail: Next refuses to clear during a page render (a mock's clock running out while its page loads finishes it
   * there) and outside a request (tests, scripts); that entry then expires on its own time.
   */
  private static clear(tag: string): void {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {
      // see above
    }
  }
}
