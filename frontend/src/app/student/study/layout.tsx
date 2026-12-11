import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { StudyFrame } from "@/domains/curriculum/components/StudyFrame";
import { StudentAuth } from "@/domains/students/server/StudentAuth";

/** The reading sheet and its bar stay put while one reading changes to the next: only the column below reloads. */
export default async function StudyLayout({
  children,
}: {
  children: ReactNode;
}) {
  const student = await StudentAuth.current();
  if (!student) redirect("/student");
  return (
    <StudyFrame me={{ name: student.name, email: student.email }}>
      {children}
    </StudyFrame>
  );
}
