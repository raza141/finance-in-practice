import { Bone } from "@/domains/mocks/components/MockSkeletons";

/** The next reading loading inside the same sheet: its colour stays, the text column shimmers. */
export default function ReadingLoading() {
  return (
    <div role="status" className="mx-auto grid max-w-[68ch] gap-4">
      <span className="sr-only">Loading the reading…</span>
      <Bone className="h-9 w-56 rounded-btn" />
      <Bone className="mt-4 h-8 w-3/4" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Bone key={i} className={`h-4 ${i % 3 === 2 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}
