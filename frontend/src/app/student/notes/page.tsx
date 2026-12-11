import { redirect } from "next/navigation";

/** The notes reader's old address (/student/notes?reading=…): the reading's page now lives under /student/study. */
export default async function OldNotesPage({
  searchParams,
}: {
  searchParams: Promise<{ reading?: string | string[] }>;
}) {
  const { reading } = await searchParams;
  redirect(
    typeof reading === "string" && /^L[23]\.\d{4}\.\d{1,2}$/.test(reading)
      ? `/student/study/${reading}`
      : "/student/study",
  );
}
