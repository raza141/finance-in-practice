"use client";

import {
  PortalBar,
  PortalTabBar,
  type NavItem,
} from "@/domains/students/components/PortalNav";
import type { Tab } from "@/domains/students/components/StudentPortal";

// ponytail: a fixed set of tabs; the portal itself hides Mocks for a student with none (it opens Home there).
const TABS: NavItem[] = [
  { id: "home", label: "Home" },
  { id: "sessions", label: "Sessions" },
  { id: "plan", label: "Plan" },
  { id: "notes", label: "Notes" },
  { id: "mocks", label: "Mocks" },
];
const go = (tab: Tab) =>
  window.location.assign(
    tab === "home"
      ? "/student"
      : tab === "notes"
        ? "/student/study"
        : `/student?tab=${tab}`,
  );

/** The portal's bar on pages outside the portal (notes reader: Notes lit; mistakes notebook: Mocks lit); every other tab goes back into the portal. */
export function NotesBar({ me, active = "notes" }: { me: { name: string; email: string }; active?: Tab }) {
  return (
    <div className="contents print:hidden">
      <PortalBar
        tabs={TABS}
        active={active}
        badges={{}}
        onGo={go}
        me={me}
        readOnly={false}
        onAccount={() => go("account")}
        onPackage={null}
        onAddCourse={null}
      />
      <PortalTabBar tabs={TABS} active={active} badges={{}} onGo={go} />
    </div>
  );
}
