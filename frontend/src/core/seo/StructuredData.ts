import { siteConfig } from "@/core/config/site";
import type { Course } from "@/domains/courses/types";
import type { PublishedArticle } from "@/domains/journal/types";
import { QuestionTaxonomy } from "@/domains/questions/services/QuestionTaxonomy";
import type { Question } from "@/domains/questions/types";
import type { Instructor } from "@/domains/team/types";

export type JsonLdNode = Record<string, unknown>;

/**
 * schema.org JSON-LD built from the site's own data (config, courses,
 * journal, instructors), so markup never drifts from what the page shows.
 * Nodes link to each other by @id: the organisation is defined once in the
 * root layout and referenced everywhere else.
 */
export class StructuredData {
  static readonly ORG_ID = `${siteConfig.url}/#organization`;
  static readonly SITE_ID = `${siteConfig.url}/#website`;

  /** Site-wide: who we are and what the site is. Rendered by the root layout. */
  static site(): JsonLdNode {
    const { whatsapp } = siteConfig.contact;
    return StructuredData.graph([
      {
        "@type": "EducationalOrganization",
        "@id": StructuredData.ORG_ID,
        name: siteConfig.name,
        url: siteConfig.url,
        logo: { "@type": "ImageObject", url: `${siteConfig.url}/brand/fip-logo.png` },
        sameAs: [siteConfig.contact.googleProfileUrl, siteConfig.contact.linkedinUrl, siteConfig.contact.instagramUrl, siteConfig.contact.youtubeUrl],
        description: siteConfig.description,
        slogan: siteConfig.tagline,
        areaServed: [
          { "@type": "City", name: "Abu Dhabi" },
          { "@type": "City", name: "Dubai" },
          { "@type": "Country", name: "United Arab Emirates" },
        ],
        knowsAbout: ["CFA Level I exam preparation", "CFA exam preparation", "FRM exam preparation", "Corporate finance", "Financial risk management", "Quantitative finance", "Python for finance", "University finance tutoring", "Financial statement analysis", "Derivatives", "Personal finance", "Budgeting"],
        // What we offer, paid and free, so search engines can describe the business by more than tutoring.
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "CFA® and FRM® preparation",
          itemListElement: [
            { "@type": "Offer", itemOffered: { "@type": "Service", name: "1-on-1 CFA® and FRM® tutoring", url: `${siteConfig.url}/courses` } },
            { "@type": "Offer", price: 0, priceCurrency: "AED", itemOffered: { "@type": "Service", name: "Free CFA® Level I question bank", url: `${siteConfig.url}/cfa/questions` } },
            { "@type": "Offer", price: 0, priceCurrency: "AED", itemOffered: { "@type": "Service", name: "Free CFA® Level I diagnostic", url: `${siteConfig.url}/cfa/diagnostic` } },
            { "@type": "Offer", price: 0, priceCurrency: "AED", itemOffered: { "@type": "WebApplication", name: "Free BA II Plus calculator online", url: `${siteConfig.url}/financial-calculator`, applicationCategory: "FinanceApplication", operatingSystem: "Any" } },
          ],
        },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "customer support",
          telephone: `+${whatsapp.number}`,
          url: `${siteConfig.url}/contact`,
          availableLanguage: ["English"],
        },
      },
      {
        "@type": "WebSite",
        "@id": StructuredData.SITE_ID,
        url: siteConfig.url,
        name: siteConfig.name,
        inLanguage: "en",
        publisher: { "@id": StructuredData.ORG_ID },
      },
    ]);
  }

  /** /about: each published instructor, tied to the organisation. */
  static instructors(instructors: readonly Instructor[]): JsonLdNode {
    return StructuredData.graph([
      ...instructors.map((person) => ({
        "@type": "Person",
        "@id": StructuredData.personId(person),
        name: person.name,
        jobTitle: person.role,
        description: person.bio,
        ...(person.photo && { image: StructuredData.absolute(person.photo) }),
        ...(person.highlights.length > 0 && { knowsAbout: person.highlights }),
        ...(person.links?.length && { sameAs: person.links.map((l) => l.href).filter((href) => href.startsWith("https://")) }),
        worksFor: { "@id": StructuredData.ORG_ID },
        url: `${siteConfig.url}/about`,
      })),
      StructuredData.breadcrumbs([{ name: "Instructor", path: "/about" }]),
    ]);
  }

  /** /journal/[slug]: built only from what the page shows (title, excerpt, dates, author, image, tags). */
  static article(article: PublishedArticle): JsonLdNode {
    const { doc } = article;
    const url = `${siteConfig.url}/journal/${doc.slug}`;
    // The article's visible FAQ block, so search and AI answers can quote it.
    const faq = doc.blocks.find((b) => b.type === "faq");
    // Our own data published as a CSV source: a Dataset (Google Dataset Search), licensed CC BY 4.0 as the article states.
    const datasets = doc.sources.filter((s) => s.url.startsWith(`${siteConfig.url}/`) && s.url.endsWith(".csv"));
    return StructuredData.graph([
      ...datasets.map((s) => ({
        "@type": "Dataset",
        "@id": `${url}#dataset-${s.id}`,
        name: s.title,
        description: doc.excerpt,
        url,
        // Dataset needs a typed creator; a bare @id to the layout's org node fails Search Console's Dataset check.
        creator: { "@type": "Organization", "@id": StructuredData.ORG_ID, name: siteConfig.name, url: siteConfig.url },
        license: "https://creativecommons.org/licenses/by/4.0/",
        isAccessibleForFree: true,
        dateModified: article.dateModified,
        distribution: { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: s.url },
      })),
      ...(faq?.type === "faq" && faq.items.length > 0
        ? [{ ...StructuredData.faq(faq.items.map((i) => ({ question: i.q, answer: i.a }))), "@context": undefined, "@id": `${url}#faq` }]
        : []),
      {
        "@type": "Article",
        "@id": `${url}#article`,
        headline: doc.title,
        description: doc.excerpt,
        datePublished: article.datePublished,
        dateModified: article.dateModified,
        ...(doc.tags.length > 0 && { keywords: doc.tags.join(", ") }),
        ...(doc.category && { articleSection: doc.category }),
        ...(doc.audience.length > 0 && { audience: { "@type": "EducationalAudience", educationalRole: doc.audience.join(", ") } }),
        inLanguage: "en",
        url,
        mainEntityOfPage: url,
        image: doc.featuredImage?.url ? StructuredData.absolute(doc.featuredImage.url) : `${siteConfig.url}/brand/fip-logo.png`,
        author: { "@type": "Person", name: article.authorName, url: `${siteConfig.url}/about` },
        publisher: { "@id": StructuredData.ORG_ID },
        isPartOf: { "@id": StructuredData.SITE_ID },
      },
      StructuredData.breadcrumbs([
        { name: "Blog", path: "/journal" },
        { name: doc.title, path: `/journal/${doc.slug}` },
      ]),
    ]);
  }

  /** /courses/[slug]: Course taught 1-on-1 in person (Abu Dhabi) or online and, when priced, an offer. */
  static course(course: Course): JsonLdNode {
    const url = `${siteConfig.url}/courses/${course.slug}`;
    return StructuredData.graph([
      {
        "@type": "Course",
        "@id": `${url}#course`,
        name: course.title,
        description: course.summary,
        url,
        inLanguage: "en",
        provider: { "@id": StructuredData.ORG_ID },
        ...(course.modules.length > 0 && {
          syllabusSections: course.modules.map((m) => ({
            "@type": "Syllabus",
            name: m.title,
            ...(m.summary && { description: m.summary }),
          })),
        }),
        hasCourseInstance: {
          "@type": "CourseInstance",
          courseMode: ["Onsite", "Online"],
          location: { "@type": "Place", name: `${siteConfig.delivery.onsiteArea}, ${siteConfig.delivery.onsiteCity}`, address: { "@type": "PostalAddress", addressLocality: siteConfig.delivery.onsiteCity, addressRegion: siteConfig.delivery.onsiteArea, addressCountry: "AE" } },
          // Free text like "8 weeks · 16 live sessions"; schema.org accepts text here.
          courseWorkload: course.duration,
          ...(course.startDate && { startDate: StructuredData.dateTime(course.startDate) }),
        },
        ...(course.priceMinor !== null && {
          offers: {
            "@type": "Offer",
            category: "Paid",
            price: (course.priceMinor / 100).toFixed(2),
            priceCurrency: course.currency,
            url,
            availability: "https://schema.org/InStock",
          },
        }),
      },
      StructuredData.breadcrumbs([
        { name: "Courses", path: "/courses" },
        { name: course.title, path: `/courses/${course.slug}` },
      ]),
    ]);
  }

  /**
   * /cfa/questions/[topic]/[slug]: a one-question Quiz (Google's education Q&A shape). Text keeps its $…$ maths source.
   * The author is the instructor whose byline the page shows, tied to their /about entry.
   */
  static question(q: Question, author?: Instructor): JsonLdNode {
    const path = QuestionTaxonomy.path(q);
    const url = `${siteConfig.url}${path}`;
    const topic = QuestionTaxonomy.topic(q.topic)?.name ?? q.topic;
    const answer = (i: number) => ({ "@type": "Answer", position: i, text: q.options[i].text });
    return StructuredData.graph([
      {
        "@type": "Quiz",
        "@id": `${url}#quiz`,
        name: q.title,
        url,
        inLanguage: "en",
        educationalLevel: QuestionTaxonomy.levelLabel(q.level),
        about: { "@type": "Thing", name: [topic, q.subtopic].filter(Boolean).join(": ") },
        ...(q.publishAt && { datePublished: q.publishAt.toISOString() }),
        dateModified: q.updatedAt.toISOString(),
        provider: { "@id": StructuredData.ORG_ID },
        ...(author && { author: { "@type": "Person", "@id": StructuredData.personId(author), name: author.name, url: `${siteConfig.url}/about` } }),
        isPartOf: { "@id": StructuredData.SITE_ID },
        hasPart: [
          {
            "@type": "Question",
            eduQuestionType: "Multiple choice",
            text: q.stem,
            suggestedAnswer: q.options.map((_, i) => answer(i)).filter((a) => a.position !== q.correct),
            acceptedAnswer: { ...answer(q.correct), ...(q.solution && { answerExplanation: { "@type": "Comment", text: q.solution } }) },
          },
        ],
      },
      StructuredData.breadcrumbs([
        { name: "Question Bank", path: "/cfa/questions" },
        { name: topic, path: `/cfa/questions/${q.topic}` },
        { name: q.title, path },
      ]),
    ]);
  }

  /** A free in-browser tool (the calculator), offered by us. */
  static webApplication(tool: { name: string; path: string; description: string; features: readonly string[] }): JsonLdNode {
    return {
      "@type": "WebApplication",
      "@id": `${siteConfig.url}${tool.path}#app`,
      name: tool.name,
      url: `${siteConfig.url}${tool.path}`,
      description: tool.description,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: tool.features,
      provider: { "@type": "Organization", "@id": StructuredData.ORG_ID, name: siteConfig.name, url: siteConfig.url },
    };
  }

  /** A page's visible FAQ, word for word (Google ignores FAQ markup that isn't on the page). */
  static faq(items: readonly { question: string; answer: string }[]): JsonLdNode {
    return {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: items.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
    };
  }

  /** Home is always the first crumb. */
  static breadcrumbs(trail: readonly { name: string; path: string }[]): JsonLdNode {
    const items = [{ name: "Home", path: "" }, ...trail];
    return {
      "@type": "BreadcrumbList",
      itemListElement: items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: item.name,
        item: `${siteConfig.url}${item.path}`,
      })),
    };
  }

  /** Serialised for a <script type="application/ld+json">; "<" escaped so content can't close the tag. */
  static serialize(node: JsonLdNode): string {
    return JSON.stringify(node).replace(/</g, "\\u003c");
  }

  /** Google wants a full datetime with zone; our dates are calendar days, so start of day in GST (the business's zone). */
  static dateTime(isoDate: string): string {
    return `${isoDate}T00:00:00+04:00`;
  }

  static graph(nodes: JsonLdNode[]): JsonLdNode {
    return { "@context": "https://schema.org", "@graph": nodes };
  }

  private static personId(person: Instructor): string {
    return `${siteConfig.url}/about#${person.id}`;
  }

  private static absolute(path: string): string {
    return path.startsWith("http") ? path : `${siteConfig.url}${path}`;
  }
}
