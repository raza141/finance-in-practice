import { BookingPanel } from "@/domains/booking/components/BookingPanel";

export function BookingSection() {
  return (
    <section id="book" aria-labelledby="book-heading" className="border-t border-line">
      <div className="page-container py-12 lg:py-16">
        <BookingPanel headingId="book-heading" />
      </div>
    </section>
  );
}
