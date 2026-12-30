import { createHmac, timingSafeEqual } from "node:crypto";

export interface StatementPeriod {
  clientId: string;
  from: string | null;
  to: string | null;
}

/**
 * The private, expiring address of one statement, so the WhatsApp gateway (which has no login) can print it.
 * Signed when the message is handed over, so nothing is stored. Signed with the gateway's secret. Pure.
 */
export class StatementLink {
  static readonly MINUTES = 60;

  private static sign(body: string, secret: string): string {
    return createHmac("sha256", secret)
      .update(`statement:${body}`)
      .digest("base64url");
  }

  static token(
    { clientId, from, to }: StatementPeriod,
    secret: string,
    now = Date.now(),
  ): string {
    const body = [
      clientId,
      from ?? "",
      to ?? "",
      now + StatementLink.MINUTES * 60_000,
    ].join("_");
    return `${body}.${StatementLink.sign(body, secret)}`;
  }

  /** Null for a changed or expired token, or with no secret. */
  static read(
    token: string,
    secret: string | undefined,
    now = Date.now(),
  ): StatementPeriod | null {
    const [body, signature, extra] = token.split(".");
    if (!secret || !body || !signature || extra !== undefined) return null;
    const given = Buffer.from(signature);
    const expected = Buffer.from(StatementLink.sign(body, secret));
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return null;
    const [clientId, from, to, expires] = body.split("_");
    return Number(expires) > now
      ? { clientId, from: from || null, to: to || null }
      : null;
  }
}
