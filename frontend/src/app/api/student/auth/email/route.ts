import { NextResponse, type NextRequest } from "next/server";

import { GoogleOAuth } from "@/domains/admin/server/GoogleOAuth";
import { EmailLink } from "@/domains/students/server/EmailLink";
import { ClassroomRepository } from "@/domains/students/server/ClassroomRepository";
import { OwnerNotice } from "@/domains/students/server/OwnerNotice";
import { PackageTable } from "@/domains/packages/services/PackageTable";
import { Batches } from "@/domains/students/services/Batches";
import { StudentAuth } from "@/domains/students/server/StudentAuth";
import { StudentRepository } from "@/domains/students/server/StudentRepository";

/** GET: links emailed before the Continue page land on it; opening a link never signs in (mail scanners open links first). */
export async function GET(request: NextRequest) {
  const origin = GoogleOAuth.canonicalOrigin(request.nextUrl.origin);
  const t = request.nextUrl.searchParams.get("t") ?? "";
  return NextResponse.redirect(new URL(`${EmailLink.CONTINUE}?t=${encodeURIComponent(t)}`, origin));
}

/**
 * POST /api/student/auth/email (t from the Continue page's form)
 * The link from our email proves the address: a registration joins (like the
 * Google "finish joining" form) and signs in; a sign-in link just signs in. Once.
 */
export async function POST(request: NextRequest) {
  const origin = GoogleOAuth.canonicalOrigin(request.nextUrl.origin);
  // 303: the browser follows a POST's redirect with a GET.
  const to = (path: string) => NextResponse.redirect(new URL(path, origin), 303);

  const repo = StudentRepository.fromEnv();
  const link = EmailLink.fromEnv()?.read(String((await request.formData()).get("t") ?? ""));
  if (!repo || !link) return to("/student?error=link_expired");

  try {
    if (link.kind === "register") {
      const registration = await repo.parked(link.id);
      if (!registration) return to("/student?error=link_expired");
      const { id, added, package: chosen } = await repo.join(registration);
      if (!added && (await repo.signedInSince(id, link.issued))) return to("/student?error=link_used");
      await StudentAuth.startSession(id, repo);
      const { name, email, phone, course, batch } = registration;
      if (added) {
        const classrooms = ClassroomRepository.fromEnv();
        const batchRow = batch && classrooms ? [Batches.noticeRow(batch, await classrooms.batchState(course, batch))] : [];
        await OwnerNotice.send(
          `New student joined: ${name}`,
          "New student joined",
          [["Name", name], ["Email", email], ["Mobile", phone], ["Course", course], ...batchRow, ...PackageTable.noticeRows(chosen), ["Signed up with", "Email link"]],
          id,
        );
      }
    } else if (link.kind === "signin") {
      const student = await repo.enrolledById(link.id);
      if (!student) return to("/student?error=link_expired");
      // ponytail: check then start isn't atomic; two Continue presses in the same instant both sign in (same student either way).
      if (await repo.signedInSince(student.id, link.issued)) return to("/student?error=link_used");
      await StudentAuth.startSession(student.id, repo);
    } else {
      // An unsubscribe link must never sign anyone in.
      return to("/student?error=link_expired");
    }
  } catch (error) {
    console.error("[student] email link failed", error);
    return to("/student?error=link_failed");
  }
  return to("/student");
}
