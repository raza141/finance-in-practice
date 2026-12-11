import { Bone } from "@/domains/mocks/components/MockSkeletons";

/** The notebook loading: the portal bar's place held (h-16, as the page draws it), then the page's own shape. */
export default function NotebookLoading() {
  return (
    <div role="status" className="relative -mt-20 min-h-screen bg-canvas">
      <span className="sr-only">Loading your mistakes notebook…</span>
      <div className="h-16 border-b border-line" />
      <div className="page-container mx-auto grid max-w-3xl gap-4 py-8 lg:py-10">
        <Bone className="h-32 rounded-3xl" />
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
