import { CatalogueContract } from "@/domains/catalogue/services/CatalogueContract";
import type { Service } from "@/domains/catalogue/types";
import { AgreementPeriod, type Period } from "@/domains/students/services/AgreementPeriod";

import type { Agreement, Currency, InvoiceItem, ItemUnit } from "../types";
import { InvoiceMath } from "./InvoiceMath";

/** What a line is priced against when added or checked. */
export interface PricingContext {
  clientId: string | null;
  currency: Currency;
  /** YYYY-MM-DD: used when a line has no dated period. */
  today: string;
}

/** A price suggestion for a line, with where it came from. */
export interface PriceSuggestion {
  rateMinor: number;
  source: "agreement" | "catalogue";
  agreementId?: string;
}

/**
 * Prices lines from agreements and the catalogue, and re-checks what the form
 * claims on save. Priority: an agreement the user picked, then the catalogue
 * price for the line's basis, currency and date, else the user types it. Never
 * borrows another basis's or currency's rate; never invents a zero. Pure.
 */
export class LinePricing {
  /** The first day a period covers ("2026-10" -> "2026-10-01", a range -> its start), or null for text. */
  static periodStart(period: string | undefined): string | null {
    if (!period) return null;
    if (/^\d{4}-\d{2}$/.test(period)) return `${period}-01`;
    const match = /^(\d{4}-\d{2}-\d{2})(\/\d{4}-\d{2}-\d{2})?$/.exec(period);
    return match ? match[1] : null;
  }

  /** Agreements of this client for this service in force on `date`, any basis (on a line the user chooses between them). */
  static agreementsFor(agreements: readonly Agreement[], clientId: string | null, serviceId: string, date: string): Agreement[] {
    return agreements.filter(
      (a) => a.clientId === clientId && a.serviceId === serviceId && !a.archivedAt && a.startsOn <= date && (a.endsOn === null || a.endsOn >= date),
    );
  }

  /**
   * A new invoice's lines from the client's agreements: those running today, else those still to start.
   * A monthly one gets its current agreement month, a package its dates. A service with two of them gets
   * no line (the owner picks), and lines stay in one currency. `recurring`: a monthly one has months left.
   * Null when nothing fills.
   */
  static agreementLines(
    agreements: readonly Agreement[],
    clientId: string | null,
    today: string,
  ): { items: InvoiceItem[]; agreement: Agreement; recurring: boolean } | null {
    const open = agreements.filter((a) => a.clientId === clientId && !a.archivedAt && (a.endsOn === null || a.endsOn >= today));
    const running = open.filter((a) => a.startsOn <= today);
    const found = running.length > 0 ? running : open;
    const single = found.filter((a) => found.filter((b) => b.serviceId === a.serviceId).length === 1);
    const used = single.filter((a) => a.currency === single[0].currency);
    if (used.length === 0) return null;
    let recurring = false;
    const items = used.map((a): InvoiceItem => {
      const month = a.unit === "month" ? (AgreementPeriod.at(a, today) ?? AgreementPeriod.nth(a, 0)) : null;
      if (month && AgreementPeriod.nth(a, month.index + 1)) recurring = true;
      const line = {
        description: a.serviceName,
        serviceId: a.serviceId,
        unit: a.unit,
        quantity: 1,
        unitMinor: a.rateMinor,
        amountMinor: a.rateMinor,
        pricingSource: "agreement" as const,
        agreementId: a.id,
      };
      if (month) return { ...line, ...LinePricing.monthLine(a, month) };
      return a.unit === "package" && a.endsOn ? { ...line, period: `${a.startsOn}/${a.endsOn}` } : line;
    });
    return { items, agreement: used[0], recurring };
  }

  /** One agreement month as a line's period and money; a month charged by days says so. */
  static monthLine(a: Agreement, month: Period): Pick<InvoiceItem, "period" | "unitMinor" | "amountMinor" | "detail"> {
    const fee = AgreementPeriod.fee(a, month);
    return {
      period: `${month.start}/${month.end}`,
      unitMinor: fee.minor,
      amountMinor: fee.minor,
      ...(fee.minor !== a.rateMinor && { detail: `${fee.days} of ${fee.of} days at ${InvoiceMath.money(a.rateMinor, a.currency)} a month` }),
    };
  }

  /** The agreement's price for a line dated `date`: a month cut short by the end date costs its days. */
  static agreementRate(a: Agreement, date: string): number {
    const month = a.unit === "month" ? AgreementPeriod.at(a, date) : null;
    return month ? AgreementPeriod.fee(a, month).minor : a.rateMinor;
  }

  /**
   * A recurring copy's line, moved to the agreement's next month (cut and charged by days at its end).
   * `more`: another month follows. Null for a line that isn't an agreement month: copy it as it is.
   */
  static nextAgreementLine(item: InvoiceItem, agreements: readonly Agreement[]): { line: InvoiceItem; more: boolean } | null {
    const a = agreements.find((x) => x.id === item.agreementId);
    const from = LinePricing.periodStart(item.period);
    const current = a && a.unit === "month" && from && item.period?.includes("/") ? AgreementPeriod.at(a, from) : null;
    const next = a && current ? AgreementPeriod.nth(a, current.index + 1) : null;
    if (!a || !next) return null;
    return { line: { ...item, detail: undefined, ...LinePricing.monthLine(a, next) }, more: AgreementPeriod.nth(a, next.index + 1) !== null };
  }

  /** The catalogue price for a service line, or null (a missing price stays missing). */
  static cataloguePrice(service: Pick<Service, "prices">, unit: ItemUnit, currency: Currency, date: string): PriceSuggestion | null {
    const price = CatalogueContract.priceOn(service.prices, unit, currency, date);
    return price ? { rateMinor: price.rateMinor, source: "catalogue" } : null;
  }

  /**
   * Lines as saved: the service code copied from the catalogue, and the price
   * source kept only when it is true (the agreement or catalogue rate really
   * is the line's rate on its date); otherwise "manual". An unknown service or
   * a basis the service doesn't offer is an error message.
   */
  static verify(items: readonly InvoiceItem[], services: readonly Service[], agreements: readonly Agreement[], context: PricingContext): InvoiceItem[] | string {
    const out: InvoiceItem[] = [];
    for (const [index, item] of items.entries()) {
      const row = `Line ${index + 1}: `;
      // Only what the server vouches for is kept from the form's claims.
      const { description, detail, period, unit: rawUnit, quantity, unitMinor, amountMinor, sourceLine } = item;
      const line: InvoiceItem = {
        description,
        ...(detail && { detail }),
        ...(period && { period }),
        unit: rawUnit,
        quantity,
        unitMinor,
        amountMinor,
        ...(sourceLine !== undefined && { sourceLine }),
      };
      if (!item.serviceId) {
        out.push({ ...line, pricingSource: "manual" });
        continue;
      }
      const service = services.find((s) => s.id === item.serviceId);
      if (!service) return `${row}that service no longer exists. Pick another or make it a custom line.`;
      const unit = item.unit as ItemUnit;
      if (!service.units.includes(unit)) return `${row}${service.code} is not billed that way. Choose one of its bases.`;
      const date = LinePricing.periodStart(item.period) ?? context.today;
      let source: InvoiceItem["pricingSource"] = "manual";
      let agreementId: string | undefined;
      if (item.pricingSource === "agreement") {
        const agreement = agreements.find((a) => a.id === item.agreementId);
        const valid =
          agreement &&
          LinePricing.agreementsFor([agreement], context.clientId, service.id, date).length === 1 &&
          agreement.unit === unit &&
          agreement.currency === context.currency &&
          LinePricing.agreementRate(agreement, date) === item.unitMinor;
        if (valid) [source, agreementId] = ["agreement", agreement.id];
      } else if (item.pricingSource === "catalogue") {
        if (LinePricing.cataloguePrice(service, unit, context.currency, date)?.rateMinor === item.unitMinor) source = "catalogue";
      }
      out.push({ ...line, serviceId: service.id, code: service.code, pricingSource: source, ...(agreementId && { agreementId }) });
    }
    return out;
  }
}
