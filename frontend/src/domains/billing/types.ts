import type { Currency } from "@/domains/invoices/types";

export type Delivery = "scheduled" | "delivered" | "cancelled" | "no_show";
export type LectureBilling = "per_lecture" | "covered" | "free";
export type LectureState = "unbilled" | "on_proforma" | "invoiced" | "written_off" | "covered" | "void";
export type RateUnit = "hour" | "session";

/** One lecture in the ledger (migration 084). */
export interface Lecture {
  id: string;
  clientId: string;
  clientName: string;
  source: "calendar" | "manual";
  bookingUid: string | null;
  sessionLogId: string | null;
  kind: "one_on_one" | "group";
  course: string;
  serviceId: string | null;
  groupSize: number | null;
  /** People this student pays for (themselves and any guests they brought); the rate is per person. */
  partySize: number;
  serviceCode: string | null;
  serviceName: string | null;
  startsAt: Date;
  delivery: Delivery;
  calendarMinutes: number | null;
  minutesOverride: number | null;
  /** The owner's correction, else Cal.com's length. */
  minutes: number;
  billing: LectureBilling;
  billCancelled: boolean;
  rateMinor: number | null;
  rateUnit: RateUnit | null;
  currency: Currency | null;
  rateFrozen: boolean;
  amountMinor: number | null;
  amountCustom: boolean;
  state: LectureState;
  documentId: string | null;
  billedMinutes: number | null;
  billedDelivery: Delivery | null;
  needsReview: string | null;
  note: string;
}

/** What is known about a lecture before it has an id: a Cal.com booking or a manual entry. */
export interface LectureDraft {
  clientId: string;
  source: "calendar" | "manual";
  bookingUid: string | null;
  sessionLogId: string | null;
  kind: "one_on_one" | "group";
  course: string;
  serviceId: string | null;
  groupSize: number | null;
  /** People this student pays for (themselves and any guests they brought); the rate is per person. */
  partySize: number;
  startsAt: Date;
  delivery: Delivery;
  calendarMinutes: number | null;
  minutesOverride: number | null;
  billing: LectureBilling;
  rateMinor: number | null;
  rateUnit: RateUnit | null;
  currency: Currency | null;
  note: string;
}

export interface Rate {
  minor: number;
  unit: RateUnit;
  currency: Currency;
}
