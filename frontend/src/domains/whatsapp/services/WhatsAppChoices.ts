import type { MessageKind } from "../types";

export type ChoiceGroup = "study" | "booking" | "class";

/**
 * The WhatsApp groups a student may turn off in the portal (080_whatsapp_choices). Payment messages
 * (invoice, receipt, overdue), the "save this number" intro and the owner's own messages always go.
 */
export class WhatsAppChoices {
  static readonly GROUPS: readonly { id: ChoiceGroup; label: string; kinds: readonly MessageKind[] }[] = [
    { id: "study", label: "Study reminders", kinds: ["study"] },
    { id: "booking", label: "Session confirmations and reminders", kinds: ["booking", "reminder"] },
    { id: "class", label: "Class posts and new mocks", kinds: ["class", "nudge", "mock"] },
  ];

  static groupOf(kind: MessageKind): ChoiceGroup | null {
    return WhatsAppChoices.GROUPS.find((g) => g.kinds.includes(kind))?.id ?? null;
  }

  static muted(kind: MessageKind, muted: readonly string[]): boolean {
    const group = WhatsAppChoices.groupOf(kind);
    return group !== null && muted.includes(group);
  }

  /** The groups left unticked on the form: every group not sent as `on`. */
  static fromForm(on: readonly string[]): ChoiceGroup[] {
    return WhatsAppChoices.GROUPS.map((g) => g.id).filter((id) => !on.includes(id));
  }

  static kindsOf(groups: readonly ChoiceGroup[]): MessageKind[] {
    return WhatsAppChoices.GROUPS.filter((g) => groups.includes(g.id)).flatMap((g) => g.kinds);
  }
}
