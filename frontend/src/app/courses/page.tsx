import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SectionHeading } from "@/core/components/ui/SectionHeading";
import { siteConfig } from "@/core/config/site";
import { ServiceCatalog } from "@/domains/education/services/ServiceCatalog";
import { CourseRepository } from "@/domains/courses/server/CourseRepository";
import { CourseFormat } from "@/domains/courses/services/CourseFormat";
import { PackageTable } from "@/domains/packages/services/PackageTable";
import type { Course } from "@/domains/courses/types";

// ISR like the course pages; admin saves revalidate it immediately.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Instructor-Led CFA® & FRM® Courses in Abu Dhabi & UAE",
  description:
    "Instructor-led 1-on-1 CFA®, FRM®, university finance and personal finance classes in Abu Dhabi or online across the UAE. AED 100–150/hour. Free 30-min diagnostic.",
  alternates: { canonical: "/courses" },
};

/** Active courses, or none without a database. A failed read throws, so ISR keeps the last good page. */
async function loadCourses(): Promise<Course[]> {
  return (await CourseRepository.fromEnv()?.active()) ?? [];
}

export default async function CoursesPage() {
  const courses = await loadCourses();

  return (
    <>
      <header className="page-container pt-10 lg:pt-12">
        <h1 className="max-w-3xl text-4xl leading-tight font-semibold sm:text-5xl">
          CFA<sup className="text-[0.4em]">®</sup>, FRM
          <sup className="text-[0.4em]">®</sup> &amp; university finance courses, 1-on-1
        </h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
          In person in Abu Dhabi or live online across the UAE. Every course starts with a free 30-minute diagnostic.
        </p>
      </header>

      {courses.length > 0 && (
        <section id="course-pages" aria-label="Courses" className="scroll-mt-20">
          <div className="page-container pt-8 pb-12 lg:pb-16">
            <ul className="grid gap-6 md:grid-cols-2">
              {courses.map((course) => (
                <li key={course.id}>
                  <Link
                    href={`/courses/${course.slug}`}
                    className="group flex h-full flex-col rounded-3xl border border-line bg-surface p-6 transition-colors hover:border-quant/60"
                  >
                    <p className="text-sm text-muted">{course.category === PackageTable.UNIVERSITY_CATEGORY ? "University" : course.category}</p>
                    <h2 className="mt-3 text-2xl font-semibold group-hover:text-quant">{course.title}</h2>
                    <p className="mt-3 flex-1 leading-relaxed text-muted">{course.summary}</p>
                    <p className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm">
                      <span className="font-semibold text-ink">{CourseFormat.hourly(course)}</span>
                      <span className="inline-flex items-center gap-1 text-quant">
                        View course
                        <ChevronRight aria-hidden className="size-3.5" />
                      </span>
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section id="curriculum" aria-labelledby="curriculum-heading" className="border-t border-line">
        <div className="page-container py-12 lg:py-16">
          <SectionHeading id="curriculum-heading" title="Beyond the exams" />
          {/* Rows in one panel, not a bento of cards: each is what it is and how to start. */}
          <ul className="mt-8 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
            {new ServiceCatalog().all().map((service) => (
              <li key={service.id} id={service.id} className="scroll-mt-24">
                <Link
                  href={siteConfig.bookingHref}
                  className="group flex flex-col gap-3 p-6 transition-colors hover:bg-ink/5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 lg:px-8"
                >
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold text-ink group-hover:text-quant">{service.title}</span>
                    <span className="mt-1 block max-w-[65ch] leading-relaxed text-muted">{service.summary}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-ink">
                    {service.fee ? <span className="tabular-data">{service.fee}</span> : "Discuss in a free diagnostic"}
                    <ChevronRight aria-hidden className="size-4 text-muted transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
