export interface ManualLectureInput {
  /** An existing client, or a new one made from `newName` (+ optional email) when empty. */
  clientId: string;
  newName: string;
  newEmail: string;
  newPhone: string;
  /** The catalogue service (its code), or empty. */
  serviceId: string;
  startsAt: Date;
  minutes: number;
  kind: "one_on_one" | "group";
  /** A group lecture's other students from the list (each billed their own rate), besides the one who booked. */
  others: string[];
  /** People the booking student brought who aren't in the list: billed to them at the same per-student rate. */
  guests: number;
  course: string;
  /** Per hour in major units as typed (per student for a group); null = the usual rate for the student. */
  rate: number | null;
  note: string;
}

export type LectureResult = { ok: true; value: ManualLectureInput } | { ok: false; error: string };

/** Validation for "Add past lecture" (any past date: the go-live date only limits what the calendar sync loads). Pure: limits mirror the 084_lectures CHECKs. The UAE has no daylight saving, so Dubai is a fixed +04:00. */
export class LectureContract {
  static readonly MIN_MINUTES = 15;
  static readonly MAX_MINUTES = 600;
  private static readonly UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  static parse(fields: Record<string, unknown>, today: string, now: Date = new Date()): LectureResult {
    const text = (name: string) => (typeof fields[name] === "string" ? (fields[name] as string).trim() : "");
    const kind = text("kind") === "group" ? "group" : "one_on_one";
    const clientId = text("clientId");
    const newName = text("newName");
    if (clientId ? !LectureContract.UUID.test(clientId) : newName.length < 2) return { ok: false, error: "Pick the student, or type a new student's name." };
    if (newName.length > 120) return { ok: false, error: "Keep the name under 120 characters." };
    const others = kind === "group" ? [...new Set(text("others").split(",").filter(Boolean))].filter((id) => id !== clientId) : [];
    if (others.some((id) => !LectureContract.UUID.test(id))) return { ok: false, error: "Pick the other students again." };
    const guests = kind === "group" ? Number(text("guests") || "0") : 0;
    if (!Number.isInteger(guests) || guests < 0 || others.length + guests > 49)
      return { ok: false, error: "Enter the number of other students as a whole number." };
    if (kind === "group" && others.length + guests < 1)
      return { ok: false, error: "A group needs at least two students: add another student or the number of other students." };
    const newEmail = text("newEmail").toLowerCase();
    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return { ok: false, error: "That email doesn't look right." };

    const newPhone = text("newPhone");
    if (newPhone.length > 40) return { ok: false, error: "Keep the phone number under 40 characters." };

    const date = text("date");
    const time = text("time");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { ok: false, error: "Pick the date and start time." };
    const startsAt = new Date(`${date}T${time}:00+04:00`);
    if (Number.isNaN(startsAt.getTime())) return { ok: false, error: "Pick the date and start time." };
    if (date > today || startsAt.getTime() > now.getTime()) return { ok: false, error: "That lecture is in the future: book it in Schedule instead." };

    const hoursRaw = text("hours").replace(",", ".");
    const minutes = Math.round(Number(hoursRaw) * 60);
    if (!/^\d+(\.\d{1,2})?$/.test(hoursRaw) || minutes < LectureContract.MIN_MINUTES || minutes > LectureContract.MAX_MINUTES) {
      return { ok: false, error: "Enter the length in hours, from 0.25 to 10 (e.g. 1.5)." };
    }
    const rateRaw = text("rate").replace(",", ".");
    const rate = rateRaw === "" ? null : Number(rateRaw);
    if (rate !== null && (!/^\d+(\.\d{1,2})?$/.test(rateRaw) || rate <= 0 || rate > 100_000))
      return { ok: false, error: "Enter the rate per hour as a number." };
    if (kind === "group" && rate === null) return { ok: false, error: "Enter the rate per student per hour." };
    const serviceId = text("serviceId");
    if (serviceId && !LectureContract.UUID.test(serviceId)) return { ok: false, error: "Pick the service again." };
    const course = text("course");
    const note = text("note");
    if (course.length > 120 || note.length > 200) return { ok: false, error: "Keep the course under 120 and the note under 200 characters." };
    return { ok: true, value: { clientId, newName, newEmail, newPhone, serviceId, startsAt, minutes, kind, others, guests, course, rate, note } };
  }
}
