import { CalcError } from "./CalcError";
import { Solver } from "./Solver";

export interface BondInputs {
  /** Settlement and redemption dates, as UTC milliseconds (see BondMath.parseDate). */
  sdt: number;
  rdt: number;
  /** Annual coupon rate, percent. */
  cpn: number;
  /** Redemption value per 100 par. */
  rv: number;
  /** true = actual/actual day count, false = 30/360. */
  act: boolean;
  /** Coupons a year: 1 or 2. */
  freq: 1 | 2;
}

/** BOND worksheet: clean price per 100 from yield (or back), and accrued interest. RDT is taken to be a coupon date. */
export class BondMath {
  /** "MM.DDYY" as keyed (EUR: "DD.MMYY"); years 50–99 are 19xx, 00–49 are 20xx. Error 6 for an impossible date. */
  static parseDate(keyed: number, eur = false): number {
    const text = Math.abs(keyed).toFixed(4);
    const [head, tail] = text.split(".");
    const first = Number(head);
    const second = Number(tail.slice(0, 2));
    const yy = Number(tail.slice(2, 4));
    const [month, day] = eur ? [second, first] : [first, second];
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    const ms = Date.UTC(year, month - 1, day);
    const d = new Date(ms);
    if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) throw new CalcError(6);
    return ms;
  }

  /** The keyed form back ("6.1204"), for showing a stored date. */
  static keyDate(ms: number, eur = false): number {
    const d = new Date(ms);
    const [a, b] = eur ? [d.getUTCDate(), d.getUTCMonth() + 1] : [d.getUTCMonth() + 1, d.getUTCDate()];
    return Number(`${a}.${String(b).padStart(2, "0")}${String(d.getUTCFullYear() % 100).padStart(2, "0")}`);
  }

  static price(b: BondInputs, yieldPct: number): { pri: number; ai: number } {
    const s = BondMath.schedule(b);
    return { pri: BondMath.priceAt(b, s, yieldPct / 100), ai: s.ai };
  }

  static yield(b: BondInputs, price: number): { yld: number; ai: number } {
    if (price <= 0) throw new CalcError(4);
    const s = BondMath.schedule(b);
    return { yld: 100 * Solver.root((y) => BondMath.priceAt(b, s, y) - price, b.cpn / 100, -0.99, 100), ai: s.ai };
  }

  private static schedule(b: BondInputs) {
    if (b.rdt <= b.sdt) throw new CalcError(6);
    if (b.cpn < 0 || b.rv < 0) throw new CalcError(4);
    const step = 12 / b.freq;
    // Count coupon dates left by stepping back from redemption until we pass settlement.
    let k = 0;
    while (BondMath.addMonths(b.rdt, -step * (k + 1)) > b.sdt) k++;
    const next = BondMath.addMonths(b.rdt, -step * k);
    const prev = BondMath.addMonths(b.rdt, -step * (k + 1));
    const days = b.act ? (from: number, to: number) => Math.round((to - from) / 86_400_000) : BondMath.days360;
    const e = b.act ? days(prev, next) : 360 / b.freq;
    const a = days(prev, b.sdt);
    const coupon = b.cpn / b.freq;
    return { n: k + 1, e, a, dsc: e - a, dsr: days(b.sdt, b.rdt), coupon, ai: (coupon * a) / e };
  }

  private static priceAt(b: BondInputs, s: ReturnType<typeof BondMath.schedule>, y: number): number {
    const m = b.freq;
    // One coupon period or less to go: simple-interest discounting, as the guidebook specifies.
    if (s.n === 1) return (b.rv + s.coupon) / (1 + ((s.dsr / s.e) * y) / m) - s.ai;
    const v = 1 + y / m;
    const lead = s.dsc / s.e;
    let pv = b.rv / v ** (s.n - 1 + lead);
    for (let k = 1; k <= s.n; k++) pv += s.coupon / v ** (k - 1 + lead);
    return pv - s.ai;
  }

  /** 30/360 day count as the BA II Plus applies it. */
  private static days360(from: number, to: number): number {
    const a = new Date(from);
    const b = new Date(to);
    const d1 = Math.min(a.getUTCDate(), 30);
    let d2 = b.getUTCDate();
    if (d2 === 31 && d1 === 30) d2 = 30;
    return (b.getUTCFullYear() - a.getUTCFullYear()) * 360 + (b.getUTCMonth() - a.getUTCMonth()) * 30 + d2 - d1;
  }

  /** Add months, clamping to the month's last day (Aug 31 − 6 months = Feb 28/29). */
  private static addMonths(ms: number, months: number): number {
    const d = new Date(ms);
    const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + months;
    const year = Math.floor(total / 12);
    const month = total - year * 12;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(d.getUTCDate(), last));
  }
}
