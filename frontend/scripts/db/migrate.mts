/**
 * Applies pending schema migrations to the Neon database in DATABASE_URL.
 *
 *   npm run db:migrate            # reads .env.local
 *
 * Each migration runs in one transaction and is recorded in
 * schema_migrations, so re-running is a no-op. Append new migrations to the
 * end of MIGRATIONS; never edit one that has already been applied.
 */
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

import { COURSE_SEEDS, cfa1DifferenceUpdateStatement, cfa1TaglineStatement, courseSeedStatement, examMethodUpdateStatement } from "./course-seeds.mts";

interface Migration {
  id: string;
  statements: string[];
}

/** Seed for 009_articles: the Journal's first article, formerly hard-coded in JournalCatalog. */
const VAR_ARTICLE = {
  title: "Three ways to compute Value at Risk",
  slug: "three-ways-to-compute-var",
  subtitle: "",
  excerpt: "Parametric, historical and Monte Carlo VaR answer the same question with different assumptions. Here is when each one earns its place.",
  format: "Explainer",
  category: "FRM & Risk Management",
  difficulty: "Intermediate",
  audience: ["FRM Part I", "Risk Professional"],
  tags: ["Risk", "FRM", "Python"],
  featuredImage: null,
  seo: {
    title: "",
    description: "Parametric, historical and Monte Carlo VaR answer the same question with different assumptions. When each one earns its place.",
    canonical: "",
    ogTitle: "",
    ogDescription: "",
    ogImage: "",
  },
  social: { hook: "", body: "", question: "", hashtags: [], imageUrl: "", carousel: [], status: "not-started" },
  cta: null,
  disclaimer: "",
  sources: [],
  blocks: [
    {
      id: "intro",
      type: "text",
      text: "Value at Risk asks one question: over a given horizon, what loss will not be exceeded with a given confidence? A one-day 99% VaR of 1 million means that on 99 days out of 100 the portfolio should lose less than 1 million. The three standard methods differ only in how they model the distribution of returns.",
    },
    { id: "h-param", type: "heading", level: 2, text: "Parametric (variance-covariance)" },
    {
      id: "param",
      type: "text",
      text: "Assume returns are normally distributed, estimate the portfolio's volatility from the covariance matrix, and scale it by the z-score for the chosen confidence level (2.33 at 99%). It is fast and transparent, which is why it dominates exam questions, but it understates fat-tailed losses.",
    },
    { id: "h-hist", type: "heading", level: 2, text: "Historical simulation" },
    {
      id: "hist",
      type: "text",
      text: "Revalue today's portfolio under every daily return in a look-back window, sort the resulting P&L and read off the loss at the chosen percentile. No distribution is assumed, so fat tails and skew in the data come through, but the answer is only as good as the window: a calm year produces a calm VaR.",
    },
    { id: "h-mc", type: "heading", level: 2, text: "Monte Carlo simulation" },
    {
      id: "mc",
      type: "text",
      text: "Specify a model for the risk factors, simulate thousands of scenarios, revalue the portfolio in each and take the percentile. It handles options and other non-linear payoffs that the parametric method gets wrong, at the cost of computation time and model risk.",
    },
    { id: "h-which", type: "heading", level: 2, text: "Which one to use" },
    {
      id: "which",
      type: "text",
      text: "For a linear portfolio and a quick answer, parametric VaR is fine. For realistic tails with enough data, use historical simulation. For options books or path-dependent exposure, Monte Carlo is the honest choice. In practice, run more than one: when they disagree, the disagreement is the insight.",
    },
  ],
};

const MIGRATIONS: Migration[] = [
  {
    id: "001_testimonials",
    statements: [
      `CREATE TABLE testimonials (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        author       text NOT NULL CHECK (char_length(author) BETWEEN 2 AND 80),
        email        text NOT NULL CHECK (char_length(email) <= 254),
        context      text NOT NULL CHECK (char_length(context) BETWEEN 2 AND 100),
        program      text NOT NULL CHECK (char_length(program) <= 60),
        quote        text NOT NULL CHECK (char_length(quote) BETWEEN 40 AND 600),
        outcome      text CHECK (char_length(outcome) <= 100),
        status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        consent_at   timestamptz NOT NULL,
        submitted_at timestamptz NOT NULL DEFAULT now(),
        reviewed_at  timestamptz
      )`,
      `CREATE INDEX testimonials_status_submitted_idx ON testimonials (status, submitted_at DESC)`,
    ],
  },
  {
    id: "002_admin_auth",
    statements: [
      // Allowlist: only rows here can sign in, by password or by Google.
      `CREATE TABLE admin_users (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email         text NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) <= 254),
        name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
        password_hash text,
        google_sub    text UNIQUE,
        active        boolean NOT NULL DEFAULT true,
        created_at    timestamptz NOT NULL DEFAULT now(),
        last_login_at timestamptz
      )`,
      // Only the SHA-256 of each session token is stored, never the token.
      `CREATE TABLE admin_sessions (
        token_hash text PRIMARY KEY,
        user_id    uuid NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL
      )`,
      `CREATE INDEX admin_sessions_user_idx ON admin_sessions (user_id)`,
    ],
  },
  {
    id: "003_courses",
    statements: [
      // Public course catalogue. Rows start inactive; only active ones are
      // served on /courses/[slug]. Fee is in minor units (fils, cents) so no
      // float rounding; null start date / price means "on request".
      `CREATE TABLE courses (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug         text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
        title        text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
        summary      text NOT NULL CHECK (char_length(summary) BETWEEN 20 AND 600),
        -- Keep in sync with CourseFormat.CATEGORIES; adding one needs a new migration.
        category     text NOT NULL CHECK (category IN (
                       'Portfolio Construction', 'Fixed Income', 'Quantitative Finance', 'Risk Management',
                       'Wealth Management', 'Financial Modeling', 'Exam Prep')),
        start_date   date,
        duration     text NOT NULL CHECK (char_length(duration) BETWEEN 2 AND 40),
        price_minor  integer CHECK (price_minor >= 0),
        currency     text NOT NULL DEFAULT 'AED' CHECK (currency ~ '^[A-Z]{3}$'),
        is_active    boolean NOT NULL DEFAULT false,
        -- [{ "title": text, "summary"?: text, "topics": [text] }, ...]
        syllabus     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(syllabus) = 'array'),
        -- A PDF committed to public/brochures/, e.g. /brochures/portfolio-ml.pdf.
        brochure_url text CHECK (brochure_url ~ '^/brochures/[A-Za-z0-9._-]+\\.pdf$'),
        created_at   timestamptz NOT NULL DEFAULT now(),
        updated_at   timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX courses_active_start_idx ON courses (is_active, start_date)`,
    ],
  },
  {
    id: "004_order_testimonials",
    statements: [
      // Testimonials become a trade ledger ("order book"). The review text
      // stays in quote and the name in author. The new fields are nullable
      // so rows submitted before this migration remain valid, but a row has
      // either all five or none (see testimonials_ledger_complete).
      // Scores are percentages (e.g. a mock exam score), so yield is the
      // relative improvement; it may be negative.
      `ALTER TABLE testimonials
        ADD COLUMN side          text CHECK (side IN ('BUY', 'HOLD')),
        ADD COLUMN ticker        text CHECK (ticker IN ('CFA', 'FRM', 'PSX', 'QUANT', 'UNI')),
        ADD COLUMN conviction    smallint CHECK (conviction BETWEEN 1 AND 10),
        ADD COLUMN before_score  smallint CHECK (before_score BETWEEN 1 AND 100),
        ADD COLUMN after_score   smallint CHECK (after_score BETWEEN 0 AND 100),
        ADD COLUMN yield_percent numeric(7, 2) GENERATED ALWAYS AS (
          round((after_score - before_score)::numeric * 100 / NULLIF(before_score, 0), 2)
        ) STORED,
        ADD CONSTRAINT testimonials_ledger_complete
          CHECK (num_nulls(side, ticker, conviction, before_score, after_score) IN (0, 5)),
        ALTER COLUMN program DROP NOT NULL`,
      `CREATE INDEX testimonials_ticker_idx ON testimonials (ticker) WHERE status = 'approved'`,
    ],
  },
  {
    id: "005_testimonial_location",
    statements: [
      // Where the learner is. Nullable for rows submitted before this
      // migration; the submission API requires both for new ones.
      `ALTER TABLE testimonials
        ADD COLUMN country text CHECK (char_length(country) BETWEEN 2 AND 60),
        ADD COLUMN city    text CHECK (char_length(city) BETWEEN 2 AND 60)`,
    ],
  },
  {
    id: "006_ticker_levels",
    statements: [
      // CFA and FRM split by exam level. Existing rows map to the first level.
      `ALTER TABLE testimonials DROP CONSTRAINT testimonials_ticker_check`,
      `UPDATE testimonials SET ticker = CASE ticker WHEN 'CFA' THEN 'CFA1' WHEN 'FRM' THEN 'FRM1' ELSE ticker END
        WHERE ticker IN ('CFA', 'FRM')`,
      `ALTER TABLE testimonials ADD CONSTRAINT testimonials_ticker_check
        CHECK (ticker IN ('CFA1', 'CFA2', 'FRM1', 'UNI', 'PSX', 'QUANT'))`,
    ],
  },
  {
    id: "007_instructors",
    statements: [
      // The teaching team on /about, managed from /admin/instructors. Lowest
      // sort_order shows first; the first active one is the home-page teaser.
      `CREATE TABLE instructors (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
        role       text NOT NULL CHECK (char_length(role) BETWEEN 2 AND 120),
        bio        text NOT NULL CHECK (char_length(bio) BETWEEN 20 AND 1200),
        background text NOT NULL DEFAULT '' CHECK (char_length(background) <= 800),
        -- JSON arrays of strings.
        education  jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(education) = 'array'),
        highlights jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(highlights) = 'array'),
        -- A file in public/team/ or an https:// image URL.
        photo_url  text CHECK (photo_url ~ '^(/team/[A-Za-z0-9._-]+|https://\\S+)$' AND char_length(photo_url) <= 500),
        sort_order integer NOT NULL DEFAULT 0,
        is_active  boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      // Seed with the profile that used to be hard-coded in InstructorCatalog.
      `INSERT INTO instructors (name, role, bio, background, education, highlights, sort_order, is_active) VALUES (
        'Muhammad Ahmed Raza',
        'Founder · Lead Instructor',
        $$Muhammad Ahmed Raza teaches financial theory through exam-style practice and practical implementation. His approach connects CFA and FRM concepts with valuation, risk models, Python workflows and real-world financial analysis.$$,
        $$Builds the in-house quant engine behind the site's pricing, risk and portfolio tools, and uses it in every 1-on-1 session.$$,
        '["MSc Data Science", "CFA Level III Candidate", "FRM Part I Passed"]',
        '["CFA®", "FRM®", "Python", "Risk & VaR"]',
        0, true
      )`,
    ],
  },
  {
    id: "008_consultancy_tickers",
    statements: [
      // Consultancy clients can leave feedback too.
      `ALTER TABLE testimonials DROP CONSTRAINT testimonials_ticker_check`,
      `ALTER TABLE testimonials ADD CONSTRAINT testimonials_ticker_check
        CHECK (ticker IN ('CFA1', 'CFA2', 'FRM1', 'UNI', 'PSX', 'QUANT', 'BIZCON', 'FINCON'))`,
    ],
  },
  {
    id: "009_articles",
    statements: [
      // Research-article roles: owners publish directly and approve; editors
      // submit for review. Everyone who is an admin today is the owner.
      `ALTER TABLE admin_users ADD COLUMN role text NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor'))`,
      `UPDATE admin_users SET role = 'owner'`,
      // One row per article. The body is a JSON document (see
      // src/domains/journal/types.ts ArticleDocument): `draft` is what the
      // editor autosaves, `published` is the snapshot readers see, so a live
      // article can be edited for days without leaking half-done changes.
      // The filter columns mirror the published snapshot (or the draft until
      // the first publish). A future date_published means "scheduled".
      // Keep the lists in sync with JournalTaxonomy.
      `CREATE TABLE articles (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        slug           text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 100),
        status         text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'archived')),
        author_id      uuid NOT NULL REFERENCES admin_users (id),
        format         text NOT NULL CHECK (format IN ('Explainer', 'Worked Example', 'Case Study', 'Python Notebook',
                         'Market Note', 'Research Commentary', 'Framework')),
        category       text CHECK (category IN ('CFA Curriculum', 'FRM & Risk Management', 'Quantitative Finance',
                         'Portfolio Management', 'Valuation & Financial Modeling', 'Python & Financial Data',
                         'Markets: Pakistan, UAE & Global')),
        difficulty     text CHECK (difficulty IN ('Foundation', 'Intermediate', 'Advanced')),
        audience       text[] NOT NULL DEFAULT '{}',
        tags           text[] NOT NULL DEFAULT '{}',
        draft          jsonb NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
        published      jsonb CHECK (jsonb_typeof(published) = 'object'),
        review_note    text CHECK (char_length(review_note) <= 2000),
        ai_review      jsonb,
        date_published timestamptz,
        date_modified  timestamptz,
        version        integer NOT NULL DEFAULT 1,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now(),
        CHECK (status <> 'published' OR (published IS NOT NULL AND date_published IS NOT NULL AND date_modified IS NOT NULL))
      )`,
      `CREATE INDEX articles_public_idx ON articles (status, date_published DESC)`,
      `CREATE INDEX articles_tags_idx ON articles USING gin (tags)`,
      `CREATE INDEX articles_author_idx ON articles (author_id)`,
      // Snapshots: every publish, manual checkpoint (Cmd+S), submit and restore.
      `CREATE TABLE article_revisions (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        article_id uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
        kind       text NOT NULL CHECK (kind IN ('publish', 'checkpoint', 'restore', 'submit')),
        document   jsonb NOT NULL,
        created_by uuid REFERENCES admin_users (id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX article_revisions_article_idx ON article_revisions (article_id, created_at DESC)`,
      // The article that used to be hard-coded in JournalCatalog, so its URL keeps working.
      `INSERT INTO articles (slug, status, author_id, format, category, difficulty, audience, tags, draft, published,
                             date_published, date_modified)
       SELECT 'three-ways-to-compute-var', 'published', id, 'Explainer', 'FRM & Risk Management', 'Intermediate',
              '{FRM Part I,Risk Professional}', '{Risk,FRM,Python}', doc, doc,
              '2026-10-04T00:00:00+04:00', '2026-10-04T00:00:00+04:00'
       FROM admin_users, (SELECT $seed$${JSON.stringify(VAR_ARTICLE)}$seed$::jsonb AS doc) AS seed
       WHERE role = 'owner' ORDER BY created_at LIMIT 1`,
    ],
  },
  {
    id: "010_article_review",
    statements: [
      // Review moves out of status into its own column, so a live article
      // stays live while an editor's changes to it wait for the owner.
      `ALTER TABLE articles DROP CONSTRAINT articles_status_check`,
      `UPDATE articles SET status = 'draft' WHERE status = 'review'`,
      `ALTER TABLE articles ADD CONSTRAINT articles_status_check CHECK (status IN ('draft', 'published', 'archived'))`,
      `ALTER TABLE articles ADD COLUMN review_state text CHECK (review_state IN ('pending', 'changes-requested'))`,
      `CREATE INDEX articles_review_idx ON articles (review_state) WHERE review_state IS NOT NULL`,
    ],
  },
  {
    id: "011_booking_blocks",
    statements: [
      // Time the owner blocks from the admin Schedule page (offline clients,
      // personal time). The public slots API drops any slot that overlaps one,
      // and booking a blocked slot is refused. 012 is reserved for invoices.
      `CREATE TABLE booking_blocks (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        starts_at   timestamptz NOT NULL,
        ends_at     timestamptz NOT NULL,
        reason      text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 120),
        created_by  uuid REFERENCES admin_users (id) ON DELETE SET NULL,
        created_at  timestamptz NOT NULL DEFAULT now(),
        CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '31 days')
      )`,
      `CREATE INDEX booking_blocks_range_idx ON booking_blocks (ends_at, starts_at)`,
    ],
  },
  {
    id: "012_invoices",
    statements: [
      // Invoice numbers come from one sequence, drawn only by the UPDATE that
      // issues a draft, so numbers are never reused and never skipped.
      // Shown as FIP-<issue year>-<seq padded to 4>.
      `CREATE SEQUENCE invoice_number_seq`,
      // Drafts are editable; once issued (sent) the content is a frozen
      // snapshot and only the status moves on (paid or void). Amounts are
      // integer minor units, computed server-side. items is
      // [{description, quantity, unitMinor, amountMinor}]. token keys the
      // public /invoice/<token> page.
      `CREATE TABLE invoices (
        id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        number_seq           integer UNIQUE,
        token                text NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 32 AND 64),
        status               text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'void')),
        booking_uid          text CHECK (char_length(booking_uid) <= 100),
        client_name          text NOT NULL CHECK (char_length(client_name) BETWEEN 1 AND 120),
        client_email         text NOT NULL CHECK (char_length(client_email) <= 254),
        currency             text NOT NULL CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        items                jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array'),
        subtotal_minor       integer NOT NULL CHECK (subtotal_minor >= 0),
        discount_minor       integer NOT NULL DEFAULT 0 CHECK (discount_minor >= 0 AND discount_minor <= subtotal_minor),
        tax_rate_bp          integer NOT NULL DEFAULT 0 CHECK (tax_rate_bp BETWEEN 0 AND 10000),
        tax_minor            integer NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
        total_minor          integer NOT NULL CHECK (total_minor >= 0),
        trn                  text NOT NULL DEFAULT '' CHECK (char_length(trn) <= 30),
        due_date             date NOT NULL,
        notes                text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
        payment_instructions text NOT NULL DEFAULT '' CHECK (char_length(payment_instructions) <= 2000),
        issue_date           date,
        created_at           timestamptz NOT NULL DEFAULT now(),
        updated_at           timestamptz NOT NULL DEFAULT now(),
        sent_at              timestamptz,
        paid_at              timestamptz,
        voided_at            timestamptz,
        CHECK ((status = 'draft') = (number_seq IS NULL)),
        CHECK ((status = 'draft') = (issue_date IS NULL))
      )`,
      `CREATE INDEX invoices_created_idx ON invoices (created_at DESC)`,
      `CREATE INDEX invoices_booking_idx ON invoices (booking_uid) WHERE booking_uid IS NOT NULL`,
      // Every email the admin panel sends (invoices, booking confirmations).
      `CREATE TABLE email_log (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        kind         text NOT NULL CHECK (kind IN ('invoice', 'confirmation')),
        to_email     text NOT NULL CHECK (char_length(to_email) <= 254),
        subject      text NOT NULL CHECK (char_length(subject) <= 300),
        invoice_id   uuid REFERENCES invoices (id) ON DELETE SET NULL,
        booking_uid  text CHECK (char_length(booking_uid) <= 100),
        provider_id  text,
        sent_at      timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX email_log_sent_idx ON email_log (sent_at DESC)`,
      `CREATE INDEX email_log_invoice_idx ON email_log (invoice_id) WHERE invoice_id IS NOT NULL`,
      `CREATE INDEX email_log_booking_idx ON email_log (booking_uid) WHERE booking_uid IS NOT NULL`,
    ],
  },
  {
    id: "013_clients_banks",
    statements: [
      // Saved clients to bill, picked from the invoice form.
      `CREATE TABLE clients (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
        email      text NOT NULL CHECK (char_length(email) <= 254),
        phone      text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 40),
        address    text NOT NULL DEFAULT '' CHECK (char_length(address) <= 500),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX clients_name_idx ON clients (lower(name))`,
      // Bank accounts shown under "Payment information". At most one default,
      // preselected on new invoices.
      `CREATE TABLE bank_accounts (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        bank_name      text NOT NULL CHECK (char_length(bank_name) BETWEEN 1 AND 120),
        account_title  text NOT NULL DEFAULT '' CHECK (char_length(account_title) <= 120),
        account_number text NOT NULL DEFAULT '' CHECK (char_length(account_number) <= 40),
        iban           text NOT NULL DEFAULT '' CHECK (char_length(iban) <= 40),
        branch         text NOT NULL DEFAULT '' CHECK (char_length(branch) <= 200),
        swift          text NOT NULL DEFAULT '' CHECK (char_length(swift) <= 20),
        is_default     boolean NOT NULL DEFAULT false,
        created_at     timestamptz NOT NULL DEFAULT now(),
        updated_at     timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX bank_accounts_one_default ON bank_accounts (is_default) WHERE is_default`,
      // Client contact and the bank are snapshotted onto the invoice (frozen
      // once issued); the ids only link back to the records. Items gain
      // "unit" and "detail" inside the jsonb, no column change.
      `ALTER TABLE invoices
        ADD COLUMN client_id uuid REFERENCES clients (id) ON DELETE SET NULL,
        ADD COLUMN client_address text NOT NULL DEFAULT '' CHECK (char_length(client_address) <= 500),
        ADD COLUMN client_phone text NOT NULL DEFAULT '' CHECK (char_length(client_phone) <= 40),
        ADD COLUMN bank_account_id uuid REFERENCES bank_accounts (id) ON DELETE SET NULL,
        ADD COLUMN bank jsonb CHECK (bank IS NULL OR jsonb_typeof(bank) = 'object')`,
      `CREATE INDEX invoices_client_idx ON invoices (client_id) WHERE client_id IS NOT NULL`,
    ],
  },
  {
    id: "014_client_plans",
    statements: [
      // What a client studies (course titles, as on their invoices) and how
      // they pay. A new invoice for the client starts from these.
      `ALTER TABLE clients
        ADD COLUMN courses text[] NOT NULL DEFAULT '{}' CHECK (cardinality(courses) <= 20),
        ADD COLUMN plan_unit text CHECK (plan_unit IN ('hour', 'month', 'on-demand', 'contract')),
        ADD COLUMN plan_fee_minor integer CHECK (plan_fee_minor >= 0),
        ADD COLUMN plan_currency text NOT NULL DEFAULT 'AED' CHECK (plan_currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        ADD COLUMN plan_notes text NOT NULL DEFAULT '' CHECK (char_length(plan_notes) <= 500)`,
    ],
  },
  {
    id: "015_course_cms",
    statements: [
      // New category list (keep in sync with CourseFormat.CATEGORIES). Old
      // values map: Exam Prep -> CFA, Wealth Management -> Financial
      // Consultancy, everything else -> Applied Finance.
      `ALTER TABLE courses DROP CONSTRAINT courses_category_check`,
      `UPDATE courses SET category = CASE category WHEN 'Exam Prep' THEN 'CFA'
        WHEN 'Wealth Management' THEN 'Financial Consultancy' ELSE 'Applied Finance' END
        WHERE category NOT IN ('CFA', 'FRM', 'Uni Finance', 'Applied Finance', 'Business Consultancy', 'Financial Consultancy')`,
      `ALTER TABLE courses ADD CONSTRAINT courses_category_check CHECK (category IN
        ('CFA', 'FRM', 'Uni Finance', 'Applied Finance', 'Business Consultancy', 'Financial Consultancy'))`,
      // Brochures may also be uploaded PDFs (Vercel Blob https URLs).
      `ALTER TABLE courses DROP CONSTRAINT courses_brochure_url_check`,
      `ALTER TABLE courses ADD CONSTRAINT courses_brochure_url_check CHECK (char_length(brochure_url) <= 500
        AND brochure_url ~ '^(/brochures/[A-Za-z0-9._-]+\\.pdf|https://\\S+\\.pdf)$')`,
      // The syllabus becomes coaching modules: [{ title, priority, summary,
      // coaching, practice, deliverable? }]. Old topics become the practice line.
      `ALTER TABLE courses RENAME COLUMN syllabus TO modules`,
      `ALTER TABLE courses RENAME CONSTRAINT courses_syllabus_check TO courses_modules_check`,
      `UPDATE courses SET modules = (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'title', m->>'title', 'priority', 'core', 'summary', coalesce(m->>'summary', ''), 'coaching', '',
          'practice', coalesce((SELECT string_agg(t, '; ') FROM jsonb_array_elements_text(coalesce(m->'topics', '[]')) AS t), '')
        ) ORDER BY ord), '[]')
        FROM jsonb_array_elements(modules) WITH ORDINALITY AS x(m, ord))`,
      // Page content. Lists are jsonb arrays in display order (see
      // src/domains/courses/types.ts); the editor always saves a course whole.
      // testimonial_ticker uses the same list as testimonials_ticker_check (008).
      // No SQL comments inside statements: --print joins each onto one line.
      `ALTER TABLE courses
        ADD COLUMN eyebrow         text NOT NULL DEFAULT '' CHECK (char_length(eyebrow) <= 40),
        ADD COLUMN audience        text NOT NULL DEFAULT '' CHECK (char_length(audience) <= 800),
        ADD COLUMN not_for         text NOT NULL DEFAULT '' CHECK (char_length(not_for) <= 800),
        ADD COLUMN difference      text NOT NULL DEFAULT '' CHECK (char_length(difference) <= 800),
        ADD COLUMN disclaimer      text NOT NULL DEFAULT '' CHECK (char_length(disclaimer) <= 800),
        ADD COLUMN cta_label       text NOT NULL DEFAULT 'Book a free call' CHECK (char_length(cta_label) BETWEEN 2 AND 40),
        ADD COLUMN booking_url     text NOT NULL DEFAULT '#book' CHECK (char_length(booking_url) <= 500
                                     AND booking_url ~ '^(#[a-z0-9-]+|/[A-Za-z0-9/_?=&.#-]*|https://\\S+)$'),
        ADD COLUMN coaching_label  text NOT NULL DEFAULT 'Official-question coaching' CHECK (char_length(coaching_label) BETWEEN 2 AND 40),
        ADD COLUMN practice_label  text NOT NULL DEFAULT 'In practice' CHECK (char_length(practice_label) BETWEEN 2 AND 40),
        ADD COLUMN method          jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(method) = 'array'),
        ADD COLUMN options         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(options) = 'array'),
        ADD COLUMN faqs            jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(faqs) = 'array'),
        ADD COLUMN seo_title       text NOT NULL DEFAULT '' CHECK (char_length(seo_title) <= 70),
        ADD COLUMN seo_description text NOT NULL DEFAULT '' CHECK (char_length(seo_description) <= 170),
        ADD COLUMN testimonial_ticker text CHECK (testimonial_ticker IN ('CFA1', 'CFA2', 'FRM1', 'UNI', 'PSX', 'QUANT', 'BIZCON', 'FINCON')),
        ADD COLUMN updated_by      uuid REFERENCES admin_users (id) ON DELETE SET NULL`,
    ],
  },
  // Sample courses (scripts/db/course-seeds.mts), one migration each so a
  // printed block stays short enough for the Vercel query editor.
  ...COURSE_SEEDS.map((seed, index) => ({
    id: `0${16 + index}_course_${seed.slug.replace(/-/g, "_")}`,
    statements: [courseSeedStatement(seed)],
  })),
  {
    id: "021_course_modes",
    statements: [
      // "N ways to learn" under the method: [{ title, description }].
      `ALTER TABLE courses ADD COLUMN modes jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(modes) = 'array')`,
      // Exam courses move to Learn / Solve / Apply / Revise. Run 016–018 first if you want the samples updated too.
      examMethodUpdateStatement(),
      cfa1DifferenceUpdateStatement(),
    ],
  },
  {
    id: "022_course_tagline",
    statements: [`ALTER TABLE courses ADD COLUMN tagline text NOT NULL DEFAULT '' CHECK (char_length(tagline) <= 80)`, cfa1TaglineStatement()],
  },
  {
    id: "023_course_weight_label",
    statements: [
      `ALTER TABLE courses ADD COLUMN weight_label text NOT NULL DEFAULT '' CHECK (char_length(weight_label) <= 40)`,
      `UPDATE courses SET weight_label = 'Official weight (2027)' WHERE category IN ('CFA', 'FRM') AND weight_label = ''`,
    ],
  },
  {
    id: "024_course_line_labels",
    statements: [
      `UPDATE courses SET coaching_label = 'Question work' WHERE coaching_label = 'Official-question coaching'`,
      `UPDATE courses SET practice_label = 'Live case' WHERE practice_label = 'In practice'`,
    ],
  },
  {
    id: "025_invoice_views",
    statements: [
      `ALTER TABLE invoices ADD COLUMN view_count integer NOT NULL DEFAULT 0,
         ADD COLUMN first_viewed_at timestamptz, ADD COLUMN last_viewed_at timestamptz`,
    ],
  },
  {
    // Payments against an invoice (an advance, the balance at session end). The
    // invoice stays 'sent' until they cover the total, then turns 'paid'.
    id: "026_invoice_payments",
    statements: [
      `CREATE TABLE invoice_payments (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id   uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        amount_minor integer NOT NULL CHECK (amount_minor > 0),
        paid_on      date NOT NULL,
        note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 80),
        created_at   timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX invoice_payments_invoice_idx ON invoice_payments (invoice_id)`,
      // Invoices already marked paid keep their income on the dashboard.
      `INSERT INTO invoice_payments (invoice_id, amount_minor, paid_on, note)
         SELECT id, total_minor, (paid_at AT TIME ZONE 'Asia/Dubai')::date, 'Paid in full'
         FROM invoices WHERE status = 'paid' AND total_minor > 0 AND paid_at IS NOT NULL`,
    ],
  },
  {
    // One row of billing settings (business details, VAT, prefixes, document texts).
    // Read over code defaults, so the app works before anything is saved.
    id: "027_settings",
    statements: [
      `CREATE TABLE settings (
        id         boolean PRIMARY KEY DEFAULT true CHECK (id),
        data       jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now(),
        updated_by uuid REFERENCES admin_users (id) ON DELETE SET NULL
      )`,
    ],
  },
  {
    // One document engine: invoices, receipts, quotes and credit notes share the
    // invoices table. Numbers are frozen as text at issue (FIP-INV-2026-0002), one
    // sequence per type; numbers already issued (FIP-2026-0001) are copied as they are.
    id: "028_documents",
    statements: [
      `ALTER TABLE invoices DROP CONSTRAINT invoices_status_check`,
      `ALTER TABLE invoices ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'sent', 'paid', 'void', 'accepted', 'declined'))`,
      `ALTER TABLE invoices
        ADD COLUMN doc_type         text NOT NULL DEFAULT 'invoice' CHECK (doc_type IN ('invoice', 'receipt', 'quote', 'credit_note')),
        ADD COLUMN number           text UNIQUE CHECK (char_length(number) <= 40),
        ADD COLUMN related_id       uuid REFERENCES invoices (id) ON DELETE SET NULL,
        ADD COLUMN payment_id       uuid REFERENCES invoice_payments (id) ON DELETE SET NULL,
        ADD COLUMN payment_terms    text NOT NULL DEFAULT 'net7'
          CHECK (payment_terms IN ('upfront', 'on_receipt', 'net7', 'net14', 'monthly', 'after_delivery')),
        ADD COLUMN payment_link     text NOT NULL DEFAULT '' CHECK (char_length(payment_link) <= 500),
        ADD COLUMN layout           text NOT NULL DEFAULT 'standard' CHECK (layout IN ('standard', 'consultancy')),
        ADD COLUMN sections         jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(sections) = 'object'),
        ADD COLUMN recurring        boolean NOT NULL DEFAULT false,
        ADD COLUMN recurs_from      uuid REFERENCES invoices (id) ON DELETE SET NULL,
        ADD COLUMN link_valid_until timestamptz`,
      `UPDATE invoices SET number = 'FIP-' || to_char(issue_date, 'YYYY') || '-' || lpad(number_seq::text, 4, '0') WHERE number_seq IS NOT NULL`,
      `ALTER TABLE invoices DROP CONSTRAINT invoices_number_seq_key`,
      `ALTER TABLE invoices ADD CONSTRAINT invoices_doc_number_seq_key UNIQUE (doc_type, number_seq)`,
      `ALTER TABLE invoices ADD CONSTRAINT invoices_number_issued_check CHECK ((status = 'draft') = (number IS NULL))`,
      `CREATE INDEX invoices_related_idx ON invoices (related_id)`,
      `CREATE SEQUENCE receipt_number_seq`,
      `CREATE SEQUENCE quote_number_seq`,
      `CREATE SEQUENCE credit_note_number_seq`,
      `ALTER TABLE invoice_payments
        ADD COLUMN method    text NOT NULL DEFAULT 'bank' CHECK (method IN ('bank', 'cash', 'card')),
        ADD COLUMN reference text NOT NULL DEFAULT '' CHECK (char_length(reference) <= 80),
        ADD COLUMN proof_url text CHECK (char_length(proof_url) <= 500)`,
      // Audit trail and share log: who or what did what to a document, and when.
      `CREATE TABLE document_events (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id uuid NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
        at          timestamptz NOT NULL DEFAULT now(),
        actor       text NOT NULL CHECK (char_length(actor) <= 120),
        event       text NOT NULL CHECK (char_length(event) <= 40),
        detail      text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 300)
      )`,
      `CREATE INDEX document_events_document_idx ON document_events (document_id, at)`,
      // History so far, from the timestamps and the email log.
      `INSERT INTO document_events (document_id, at, actor, event) SELECT id, created_at, 'system', 'created' FROM invoices`,
      `INSERT INTO document_events (document_id, at, actor, event) SELECT id, sent_at, 'system', 'issued' FROM invoices WHERE sent_at IS NOT NULL`,
      `INSERT INTO document_events (document_id, at, actor, event) SELECT id, paid_at, 'system', 'paid' FROM invoices WHERE paid_at IS NOT NULL`,
      `INSERT INTO document_events (document_id, at, actor, event) SELECT id, voided_at, 'system', 'voided' FROM invoices WHERE voided_at IS NOT NULL`,
      `INSERT INTO document_events (document_id, at, actor, event, detail)
         SELECT invoice_id, sent_at, 'system', 'shared', left('email to ' || to_email, 300) FROM email_log WHERE invoice_id IS NOT NULL`,
    ],
  },
  {
    // Billing units are now month / session / hour / milestone / fee. Drafts and
    // client plans move over; issued documents keep the unit they were issued with.
    id: "029_billing_units",
    statements: [
      `ALTER TABLE clients DROP CONSTRAINT clients_plan_unit_check`,
      `UPDATE clients SET plan_unit = CASE plan_unit WHEN 'on-demand' THEN 'session' WHEN 'contract' THEN 'fee' ELSE plan_unit END
         WHERE plan_unit IN ('on-demand', 'contract')`,
      `ALTER TABLE clients ADD CONSTRAINT clients_plan_unit_check CHECK (plan_unit IN ('month', 'session', 'hour', 'milestone', 'fee'))`,
      `UPDATE invoices SET items = (
         SELECT jsonb_agg(CASE e->>'unit' WHEN 'on-demand' THEN jsonb_set(e, '{unit}', '"session"')
                                          WHEN 'contract' THEN jsonb_set(e, '{unit}', '"fee"') ELSE e END ORDER BY o)
         FROM jsonb_array_elements(items) WITH ORDINALITY AS t (e, o))
       WHERE status = 'draft' AND jsonb_array_length(items) > 0`,
    ],
  },
  {
    // Billing phase 0. Terms gain Net 30, a custom day count and an explicit due date;
    // the due date of an invoice is now counted from its issue date. One live invoice
    // per quote, and a payment form submitted twice records one payment.
    id: "030_billing_safeguards",
    statements: [
      `ALTER TABLE invoices DROP CONSTRAINT invoices_payment_terms_check`,
      `ALTER TABLE invoices
        ADD CONSTRAINT invoices_payment_terms_check
          CHECK (payment_terms IN ('upfront', 'on_receipt', 'net7', 'net14', 'net30', 'custom', 'date', 'monthly', 'after_delivery')),
        ADD COLUMN terms_days integer CHECK (terms_days BETWEEN 0 AND 365),
        ADD CONSTRAINT invoices_custom_terms_days_check CHECK ((payment_terms = 'custom') = (terms_days IS NOT NULL))`,
      `CREATE UNIQUE INDEX invoices_one_invoice_per_quote ON invoices (related_id) WHERE doc_type = 'invoice' AND status <> 'void'`,
      `ALTER TABLE invoice_payments ADD COLUMN submission_key uuid UNIQUE`,
    ],
  },
  {
    // Service catalogue: what is sold (a code and a name), separate from how it is
    // billed (dated prices per basis and currency). Archived services stay for history.
    // "package" joins the billing bases (a fixed-price bundle, standard layout).
    id: "031_services",
    statements: [
      `CREATE EXTENSION IF NOT EXISTS btree_gist`,
      `CREATE TABLE services (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code         text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
        name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
        description  text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
        category     text NOT NULL DEFAULT '' CHECK (char_length(category) <= 60),
        units        text[] NOT NULL CHECK (cardinality(units) BETWEEN 1 AND 6
                       AND units <@ ARRAY['month', 'session', 'hour', 'package', 'fee', 'milestone']),
        default_unit text CHECK (default_unit IS NULL OR default_unit = ANY (units)),
        archived_at  timestamptz,
        created_at   timestamptz NOT NULL DEFAULT now(),
        updated_at   timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE UNIQUE INDEX services_code_key ON services (code)`,
      // One price per service, basis and currency on any day: a new price ends the open one
      // (checked at commit, so both happen in one statement).
      `CREATE TABLE service_prices (
        id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        service_id     uuid NOT NULL REFERENCES services (id) ON DELETE CASCADE,
        unit           text NOT NULL CHECK (unit IN ('month', 'session', 'hour', 'package', 'fee', 'milestone')),
        currency       text NOT NULL CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        rate_minor     integer NOT NULL CHECK (rate_minor > 0 AND rate_minor <= 1000000000),
        effective_from date NOT NULL,
        effective_to   date CHECK (effective_to IS NULL OR effective_to >= effective_from),
        created_at     timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT service_prices_no_overlap EXCLUDE USING gist (
          service_id WITH =, unit WITH =, currency WITH =, daterange(effective_from, effective_to, '[]') WITH &&
        ) DEFERRABLE INITIALLY DEFERRED
      )`,
      `ALTER TABLE clients DROP CONSTRAINT clients_plan_unit_check`,
      `ALTER TABLE clients ADD CONSTRAINT clients_plan_unit_check CHECK (plan_unit IN ('month', 'session', 'hour', 'package', 'milestone', 'fee'))`,
    ],
  },
  {
    // Client agreements (an agreed rate for one service, basis and currency over dates,
    // with optional terms), client default terms, quote acceptance evidence and quote
    // revisions. Acceptance belongs to one issued quote row: a revision is a new row.
    id: "032_agreements_quotes",
    statements: [
      `CREATE TABLE client_agreements (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id     uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        service_id    uuid NOT NULL REFERENCES services (id) ON DELETE RESTRICT,
        unit          text NOT NULL CHECK (unit IN ('month', 'session', 'hour', 'package', 'fee', 'milestone')),
        currency      text NOT NULL CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        rate_minor    integer NOT NULL CHECK (rate_minor > 0 AND rate_minor <= 1000000000),
        starts_on     date NOT NULL,
        ends_on       date CHECK (ends_on IS NULL OR ends_on >= starts_on),
        payment_terms text CHECK (payment_terms IN ('on_receipt', 'net7', 'net14', 'net30', 'custom')),
        terms_days    integer CHECK (terms_days BETWEEN 0 AND 365),
        schedule      text NOT NULL DEFAULT '' CHECK (char_length(schedule) <= 200),
        scope         text NOT NULL DEFAULT '' CHECK (char_length(scope) <= 500),
        archived_at   timestamptz,
        created_at    timestamptz NOT NULL DEFAULT now(),
        CHECK ((payment_terms = 'custom') = (terms_days IS NOT NULL) OR (payment_terms IS NULL AND terms_days IS NULL))
      )`,
      `CREATE INDEX client_agreements_client_idx ON client_agreements (client_id)`,
      `ALTER TABLE clients
        ADD COLUMN payment_terms text CHECK (payment_terms IN ('on_receipt', 'net7', 'net14', 'net30', 'custom')),
        ADD COLUMN terms_days integer CHECK (terms_days BETWEEN 0 AND 365),
        ADD CONSTRAINT clients_custom_terms_check CHECK ((payment_terms = 'custom') = (terms_days IS NOT NULL) OR (payment_terms IS NULL AND terms_days IS NULL))`,
      `ALTER TABLE invoices DROP CONSTRAINT invoices_status_check`,
      `ALTER TABLE invoices
        ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft', 'sent', 'paid', 'void', 'accepted', 'declined', 'superseded')),
        ADD COLUMN supersedes_id uuid REFERENCES invoices (id) ON DELETE SET NULL`,
      // One live revision per quote, so "Revise" pressed twice opens the same draft.
      `CREATE UNIQUE INDEX invoices_one_revision ON invoices (supersedes_id) WHERE status <> 'void'`,
      `CREATE TABLE quote_acceptances (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        quote_id     uuid NOT NULL UNIQUE REFERENCES invoices (id) ON DELETE CASCADE,
        accepted_at  timestamptz NOT NULL,
        approver     text NOT NULL CHECK (char_length(approver) BETWEEN 1 AND 120),
        method       text NOT NULL CHECK (method IN ('email', 'whatsapp', 'signed', 'verbal', 'other')),
        notes        text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
        evidence_url text CHECK (evidence_url ~ '^https://' AND char_length(evidence_url) <= 500),
        recorded_by  text NOT NULL CHECK (char_length(recorded_by) <= 120),
        recorded_at  timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    // Free-resource leads: one row per email and resource. A repeat request bumps
    // the counter; marketing consent is opt-in and never switched off by a repeat.
    id: "033_leads",
    statements: [
      `CREATE TABLE leads (
        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email             text NOT NULL CHECK (char_length(email) <= 254 AND email = lower(email)),
        resource_id       text NOT NULL CHECK (char_length(resource_id) BETWEEN 1 AND 60),
        source            text NOT NULL DEFAULT '' CHECK (char_length(source) <= 80),
        marketing_opt_in  boolean NOT NULL DEFAULT false,
        requests          integer NOT NULL DEFAULT 1,
        created_at        timestamptz NOT NULL DEFAULT now(),
        last_requested_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (email, resource_id)
      )`,
      `CREATE INDEX leads_created_idx ON leads (created_at DESC)`,
    ],
  },
  {
    // Optional LinkedIn profile per instructor: a link on /about and a Person sameAs.
    id: "034_instructor_linkedin",
    statements: [
      `ALTER TABLE instructors ADD COLUMN linkedin_url text
        CHECK (linkedin_url ~ '^https://([a-z]{2,3}\\.)?linkedin\\.com/in/[A-Za-z0-9_%-]+/?$' AND char_length(linkedin_url) <= 200)`,
    ],
  },
  {
    // Student sign-in (Google). Only clients with at least one course may sign in;
    // the session lookup re-checks that, so clearing a client's courses locks them out.
    id: "035_student_sessions",
    statements: [
      `CREATE TABLE student_sessions (
        token_hash text PRIMARY KEY,
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL
      )`,
      `CREATE INDEX student_sessions_client_idx ON student_sessions (client_id)`,
    ],
  },
  {
    // Per-student study plan shown on /student: dated topics with a status and an
    // optional material link (e.g. a Google Drive file shared with the student).
    id: "036_study_plan",
    statements: [
      `CREATE TABLE study_plan_items (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id    uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        due_on       date,
        topic        text NOT NULL CHECK (char_length(topic) BETWEEN 2 AND 160),
        status       text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'done', 'skipped')),
        note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
        material_url text CHECK (material_url ~ '^https://' AND char_length(material_url) <= 500),
        created_at   timestamptz NOT NULL DEFAULT now(),
        updated_at   timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX study_plan_items_client_idx ON study_plan_items (client_id, due_on)`,
    ],
  },
  {
    // Public "Register" on /student. Insert-only from the website: a request never
    // touches a clients row. The owner approves it in admin Clients (that creates
    // or updates the client with a course) or dismisses it.
    id: "037_student_registrations",
    statements: [
      `CREATE TABLE student_registrations (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name       text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
        email      text NOT NULL CHECK (char_length(email) <= 254 AND email = lower(email)),
        phone      text NOT NULL CHECK (char_length(phone) BETWEEN 7 AND 25),
        course     text NOT NULL CHECK (char_length(course) BETWEEN 2 AND 200),
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX student_registrations_created_idx ON student_registrations (created_at DESC)`,
    ],
  },
  {
    // A Google Classroom invite per course (one class per course or batch: announcements,
    // mocks, shared files). Private: only enrolled students see it, on /student.
    id: "038_course_classroom",
    statements: [
      `ALTER TABLE courses ADD COLUMN classroom_url text
        CHECK (classroom_url ~ '^https://classroom\\.google\\.com/' AND char_length(classroom_url) <= 300)`,
    ],
  },
  {
    // Owner controls for the self-service portal: a student asks for a course's
    // Classroom and only sees the invite once approved (removable again); public
    // YouTube videos on /resources; clients the owner hasn't opened yet
    // (seen_at NULL, set by self-joins) for the admin "new" badge.
    id: "039_portal_controls",
    statements: [
      `CREATE TABLE classroom_access (
        client_id    uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course       text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        status       text NOT NULL CHECK (status IN ('requested', 'approved', 'removed')),
        requested_at timestamptz NOT NULL DEFAULT now(),
        decided_at   timestamptz,
        PRIMARY KEY (client_id, course)
      )`,
      `CREATE INDEX classroom_access_requested_idx ON classroom_access (requested_at) WHERE status = 'requested'`,
      `CREATE TABLE videos (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        youtube_id text NOT NULL UNIQUE CHECK (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
        title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `ALTER TABLE clients ADD COLUMN seen_at timestamptz DEFAULT now()`,
    ],
  },
  {
    // A Google Classroom just for one student (mentorship: own books, own level).
    // The owner adds it, so it shows in that student's portal at once.
    id: "040_private_classrooms",
    statements: [
      `CREATE TABLE private_classrooms (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
        note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 160),
        url        text NOT NULL CHECK (url ~ '^https://classroom\\.google\\.com/' AND char_length(url) <= 300),
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX private_classrooms_client_idx ON private_classrooms (client_id)`,
    ],
  },
  {
    // The owner's read-only Google Classroom connection (one row; the refresh
    // token is AES-GCM encrypted by the app), each client's Classroom email when
    // it differs from their portal email, and when they last opened their feed.
    id: "041_classroom_sync",
    statements: [
      `CREATE TABLE classroom_connection (
        id            smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        google_email  text NOT NULL CHECK (char_length(google_email) <= 254),
        refresh_token text NOT NULL CHECK (char_length(refresh_token) <= 2000),
        connected_at  timestamptz NOT NULL DEFAULT now()
      )`,
      `ALTER TABLE clients ADD COLUMN classroom_email text
        CHECK (classroom_email IS NULL OR (char_length(classroom_email) <= 254 AND classroom_email = lower(classroom_email)))`,
      `ALTER TABLE clients ADD COLUMN feed_seen_at timestamptz`,
    ],
  },
  {
    // Weekly "your week in class" email: students can switch it off; the send
    // time stops a repeated cron run from emailing twice.
    id: "042_weekly_digest",
    statements: [`ALTER TABLE clients ADD COLUMN digest_off boolean NOT NULL DEFAULT false`, `ALTER TABLE clients ADD COLUMN digest_sent_at timestamptz`],
  },
  {
    // Batches: an exam course (CFA L1/L2, FRM) runs one Google class per sitting,
    // e.g. "CFA Level I · Nov 2026". Students pick their sitting; the class comes
    // from the batch, matched by (course, label) so a student who picked a sitting
    // before its batch was opened picks it up once it is. The CFA Level I course
    // class (and any CFA L2 / FRM one) becomes its Nov 2026 batch, with the course's students in it.
    id: "043_batches",
    statements: [
      `CREATE TABLE batches (
        id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        course        text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        label         text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
        exam_date     date NOT NULL,
        classroom_url text CHECK (classroom_url ~ '^https://classroom\\.google\\.com/' AND char_length(classroom_url) <= 300),
        created_at    timestamptz NOT NULL DEFAULT now(),
        UNIQUE (course, label)
      )`,
      `CREATE UNIQUE INDEX batches_classroom_url_key ON batches (classroom_url) WHERE classroom_url IS NOT NULL`,
      `CREATE TABLE client_batches (
        client_id uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course    text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        label     text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
        PRIMARY KEY (client_id, course)
      )`,
      `ALTER TABLE student_registrations ADD COLUMN batch text NOT NULL DEFAULT '' CHECK (char_length(batch) <= 40)`,
      `INSERT INTO batches (course, label, exam_date, classroom_url)
        SELECT DISTINCT ON (title) title, 'Nov 2026',
          CASE testimonial_ticker WHEN 'CFA1' THEN DATE '2026-11-10' WHEN 'CFA2' THEN DATE '2026-11-15' ELSE DATE '2026-11-14' END,
          classroom_url FROM courses
        WHERE testimonial_ticker IN ('CFA1', 'CFA2', 'FRM1') AND classroom_url IS NOT NULL ORDER BY title, is_active DESC`,
      `INSERT INTO client_batches (client_id, course, label)
        SELECT c.id, b.course, b.label FROM clients c JOIN batches b ON b.course = ANY(c.courses)`,
      `UPDATE courses SET classroom_url = NULL WHERE testimonial_ticker IN ('CFA1', 'CFA2', 'FRM1')`,
    ],
  },
  {
    // WhatsApp: a gateway on the owner's Mac (whatsapp-gateway/) links one number
    // and sends what the website queues here. whatsapp_link is its one-row state:
    // the linked number, the owner's link/unlink command, test mode (test_phone:
    // every message goes to the owner instead) and the heartbeat. enabled_at is when
    // a number was first linked: bookings, documents and class posts from before it
    // are never announced. whatsapp_messages is the outbox, one row per message,
    // dedupe_key making each event's message at most one. A client gets the
    // "save this number" intro before anything else, per phone number
    // (whatsapp_intro_phone), and whatsapp_off is their STOP. whatsapp_class_posts
    // remembers each Classroom post seen: private classes send at once, batch
    // posts wait for the owner to pick who gets them.
    id: "044_whatsapp",
    statements: [
      `CREATE TABLE whatsapp_link (
        id            smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        state         text NOT NULL DEFAULT 'offline' CHECK (state IN ('offline', 'connecting', 'pairing', 'connected', 'logged_out')),
        state_since   timestamptz NOT NULL DEFAULT now(),
        phone         text CHECK (phone ~ '^[0-9]{8,15}$'),
        command       text CHECK (command IN ('link', 'unlink')),
        command_phone text CHECK (command_phone ~ '^[0-9]{8,15}$'),
        pairing_code  text CHECK (char_length(pairing_code) <= 20),
        test_phone    text CHECK (test_phone ~ '^[0-9]{8,15}$'),
        live          boolean NOT NULL DEFAULT false,
        enabled_at    timestamptz,
        last_seen_at  timestamptz,
        last_scan_at  timestamptz,
        alerted_at    timestamptz,
        updated_at    timestamptz NOT NULL DEFAULT now()
      )`,
      `INSERT INTO whatsapp_link DEFAULT VALUES`,
      `CREATE TABLE whatsapp_messages (
        id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        dedupe_key      text NOT NULL UNIQUE CHECK (char_length(dedupe_key) <= 200),
        kind            text NOT NULL CHECK (kind IN ('intro', 'number', 'booking', 'reminder', 'invoice', 'receipt', 'overdue', 'class', 'nudge')),
        client_id       uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        phone           text NOT NULL CHECK (phone ~ '^[0-9]{8,15}$'),
        body            text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
        ref             text CHECK (char_length(ref) <= 200),
        document_token  text CHECK (char_length(document_token) <= 64),
        attachment_name text CHECK (char_length(attachment_name) <= 160),
        status          text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'unknown', 'cancelled', 'expired')),
        not_before      timestamptz NOT NULL DEFAULT now(),
        expires_at      timestamptz,
        quiet_ok        boolean NOT NULL DEFAULT false,
        sent_to         text CHECK (char_length(sent_to) <= 15),
        error           text CHECK (char_length(error) <= 300),
        created_at      timestamptz NOT NULL DEFAULT now(),
        claimed_at      timestamptz,
        sent_at         timestamptz
      )`,
      `CREATE INDEX whatsapp_messages_queue_idx ON whatsapp_messages (not_before) WHERE status IN ('queued', 'sending')`,
      `CREATE INDEX whatsapp_messages_ref_idx ON whatsapp_messages (ref) WHERE ref IS NOT NULL`,
      `CREATE INDEX whatsapp_messages_created_idx ON whatsapp_messages (created_at DESC)`,
      `ALTER TABLE clients
        ADD COLUMN whatsapp_intro_phone text CHECK (char_length(whatsapp_intro_phone) <= 15),
        ADD COLUMN whatsapp_off boolean NOT NULL DEFAULT false`,
      `CREATE TABLE whatsapp_class_posts (
        item_id     text PRIMARY KEY CHECK (char_length(item_id) <= 100),
        course_id   text NOT NULL CHECK (char_length(course_id) <= 100),
        class_title text NOT NULL CHECK (char_length(class_title) <= 300),
        kind        text NOT NULL CHECK (kind IN ('mock', 'assignment', 'material', 'announcement')),
        title       text NOT NULL CHECK (char_length(title) <= 300),
        link        text CHECK (char_length(link) <= 500),
        due_at      timestamptz,
        recipients  jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(recipients) = 'array'),
        unmatched   integer NOT NULL DEFAULT 0,
        status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'dismissed', 'auto')),
        posted_at   timestamptz NOT NULL,
        created_at  timestamptz NOT NULL DEFAULT now(),
        decided_at  timestamptz
      )`,
      `CREATE INDEX whatsapp_class_posts_status_idx ON whatsapp_class_posts (status, posted_at DESC)`,
    ],
  },
  {
    // CFA question of the day. A question is live once publish_at has passed
    // (null = draft). Options are [{text, why}], three or four of them.
    // cfa_question_switch keeps the public pages and the daily email off until
    // the owner turns them on; leads.unsubscribed_at stops the daily email.
    id: "045_cfa_questions",
    statements: [
      `CREATE TABLE cfa_questions (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code        text NOT NULL UNIQUE CHECK (char_length(code) <= 40),
        level       smallint NOT NULL CHECK (level IN (1, 2, 3)),
        topic       text NOT NULL CHECK (topic ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(topic) <= 60),
        subtopic    text NOT NULL DEFAULT '' CHECK (char_length(subtopic) <= 80),
        difficulty  text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
        slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 80),
        title       text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 120),
        description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
        stem        text NOT NULL CHECK (char_length(stem) BETWEEN 10 AND 5000),
        options     jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 3 AND 4),
        correct     smallint NOT NULL CHECK (correct BETWEEN 0 AND 3),
        formula     text NOT NULL DEFAULT '' CHECK (char_length(formula) <= 2000),
        solution    text NOT NULL DEFAULT '' CHECK (char_length(solution) <= 10000),
        trap        text NOT NULL DEFAULT '' CHECK (char_length(trap) <= 2000),
        image_url   text CHECK (char_length(image_url) <= 500),
        image_alt   text NOT NULL DEFAULT '' CHECK (char_length(image_alt) <= 300),
        source      text NOT NULL DEFAULT '' CHECK (char_length(source) <= 200),
        publish_at  timestamptz,
        emailed_at  timestamptz,
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX cfa_questions_live_idx ON cfa_questions (publish_at DESC) WHERE publish_at IS NOT NULL`,
      `CREATE TABLE cfa_question_switch (
        id         smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        pages_on   boolean NOT NULL DEFAULT false,
        emails_on  boolean NOT NULL DEFAULT false,
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `INSERT INTO cfa_question_switch DEFAULT VALUES`,
      `ALTER TABLE leads ADD COLUMN unsubscribed_at timestamptz`,
    ],
  },
  {
    // The owner's On/Off switch for WhatsApp. The gateway runs from login (launchd)
    // and keeps polling; while off it drops the connection (the session stays, no
    // re-pairing) and nothing is sent.
    id: "046_whatsapp_switch",
    statements: [`ALTER TABLE whatsapp_link ADD COLUMN gateway_on boolean NOT NULL DEFAULT true`],
  },
  {
    // Linking by QR code (shown on the admin page) instead of a pairing code typed
    // on the phone. command_phone and pairing_code are no longer used.
    id: "047_whatsapp_qr",
    statements: [`ALTER TABLE whatsapp_link ADD COLUMN pairing_qr text CHECK (char_length(pairing_qr) <= 1000)`],
  },
  {
    // The owner's practitioner insight on a question: two or three sentences from
    // practice, shown with the instructor's byline.
    id: "048_cfa_question_insight",
    statements: [`ALTER TABLE cfa_questions ADD COLUMN insight text NOT NULL DEFAULT '' CHECK (char_length(insight) <= 400)`],
  },
  {
    // The time a student actually studied, set by the owner: a Cal.com booking's
    // real length (booked 1 h, studied 2; 0 = didn't happen), or a session never
    // booked in Cal.com (on_date instead of booking_uid). Read by the portal's
    // Hours & payments tab; nothing is written back to Cal.com.
    id: "049_session_log",
    statements: [
      `CREATE TABLE session_log (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id   uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        booking_uid text CHECK (char_length(booking_uid) BETWEEN 1 AND 100),
        on_date     date,
        minutes     integer NOT NULL CHECK (minutes BETWEEN 0 AND 600),
        note        text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now(),
        CHECK ((booking_uid IS NULL) <> (on_date IS NULL))
      )`,
      `CREATE UNIQUE INDEX session_log_booking_idx ON session_log (client_id, booking_uid) WHERE booking_uid IS NOT NULL`,
      `CREATE INDEX session_log_client_idx ON session_log (client_id)`,
    ],
  },
  {
    // Monthly allowances and acceptance. An agreement can include hours a month
    // (unused hours don't carry over); the student accepts it in their portal,
    // recorded with the terms version they saw. site_terms keeps every published
    // version of the terms page (the newest is live). hour_requests: a student
    // who used their allowance asks for more; the owner approves it as included
    // ("free"), as extra to pay ("billed"), or declines.
    id: "050_allowances_terms",
    statements: [
      `CREATE TABLE site_terms (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        body       text NOT NULL CHECK (char_length(body) BETWEEN 50 AND 40000),
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by uuid REFERENCES admin_users (id) ON DELETE SET NULL
      )`,
      `ALTER TABLE client_agreements
        ADD COLUMN hours_per_month numeric(5, 2) CHECK (hours_per_month > 0 AND hours_per_month <= 300),
        ADD COLUMN accepted_at timestamptz,
        ADD COLUMN accepted_terms uuid REFERENCES site_terms (id) ON DELETE SET NULL`,
      `ALTER TABLE clients
        ADD COLUMN terms_accepted_at timestamptz,
        ADD COLUMN terms_version uuid REFERENCES site_terms (id) ON DELETE SET NULL`,
      `CREATE TABLE hour_requests (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id    uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        agreement_id uuid NOT NULL REFERENCES client_agreements (id) ON DELETE CASCADE,
        month        text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
        hours        numeric(5, 2) NOT NULL CHECK (hours > 0 AND hours <= 100),
        note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
        status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'free', 'billed', 'declined')),
        created_at   timestamptz NOT NULL DEFAULT now(),
        decided_at   timestamptz
      )`,
      `CREATE INDEX hour_requests_client_idx ON hour_requests (client_id, month)`,
      // At most one open request per agreement and month: asking twice never doubles up.
      `CREATE UNIQUE INDEX hour_requests_pending_idx ON hour_requests (agreement_id, month) WHERE status = 'pending'`,
    ],
  },
  {
    // A quote can be an agreement: its dates and hours a month (invoices.agreement).
    // The client accepts it online from the quote link (method 'online'), which
    // creates the client agreement (client_agreements.quote_id, at most one per quote).
    id: "051_quote_agreements",
    statements: [
      `ALTER TABLE invoices ADD COLUMN agreement jsonb CHECK (agreement IS NULL OR (doc_type = 'quote' AND jsonb_typeof(agreement) = 'object'))`,
      `ALTER TABLE client_agreements ADD COLUMN quote_id uuid REFERENCES invoices (id) ON DELETE SET NULL`,
      `CREATE UNIQUE INDEX client_agreements_quote_idx ON client_agreements (quote_id) WHERE quote_id IS NOT NULL`,
      `ALTER TABLE quote_acceptances DROP CONSTRAINT quote_acceptances_method_check`,
      `ALTER TABLE quote_acceptances ADD CONSTRAINT quote_acceptances_method_check CHECK (method IN ('email', 'whatsapp', 'signed', 'verbal', 'other', 'online'))`,
    ],
  },
  {
    // Packages on /pricing (Admin → Pricing): hours for a price, or Custom (both null).
    // A student picks one at registration and keeps it (clients.package_id) until they
    // ask for another (requested_package_id) and the owner applies it. A priced package
    // becomes a 'package' agreement on the PKG service, its hours in hours_per_month
    // (for a package: the total, not a month).
    id: "053_packages",
    statements: [
      `CREATE TABLE packages (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name        text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
        tagline     text NOT NULL DEFAULT '' CHECK (char_length(tagline) <= 160),
        hours       integer CHECK (hours BETWEEN 1 AND 300),
        price_minor integer CHECK (price_minor > 0 AND price_minor <= 1000000000),
        currency    text NOT NULL DEFAULT 'AED' CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        features    jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(features) = 'array'),
        position    integer NOT NULL DEFAULT 0,
        featured    boolean NOT NULL DEFAULT false,
        is_active   boolean NOT NULL DEFAULT true,
        created_at  timestamptz NOT NULL DEFAULT now(),
        updated_at  timestamptz NOT NULL DEFAULT now(),
        CHECK ((hours IS NULL) = (price_minor IS NULL))
      )`,
      `ALTER TABLE clients
        ADD COLUMN package_id uuid REFERENCES packages (id) ON DELETE SET NULL,
        ADD COLUMN requested_package_id uuid REFERENCES packages (id) ON DELETE SET NULL,
        ADD COLUMN package_requested_at timestamptz`,
      `ALTER TABLE student_registrations ADD COLUMN package_id uuid REFERENCES packages (id) ON DELETE SET NULL`,
      `INSERT INTO services (code, name, description, category, units, default_unit)
        VALUES ('PKG', 'Coaching package', 'Live 1-on-1 hours, used as booked', 'CFA', ARRAY['package'], 'package')
        ON CONFLICT (code) DO NOTHING`,
      `INSERT INTO packages (name, tagline, hours, price_minor, position, featured, features) VALUES
        ('Focused Session', 'One live hour on the topic you choose', 1, 15000, 1, false,
          '[{"label":"Guided end-of-chapter practice","value":"Selected questions"},{"label":"Personal study plan","value":""},{"label":"Topic teaching","value":"Selected concept"},{"label":"Progress and accountability","value":"Session recap"},{"label":"Concept clarification","value":"Included"},{"label":"Session action points","value":"Included"},{"label":"Real-world finance examples","value":"Included"},{"label":"Mock-result review","value":"Within your hours"},{"label":"Student portal access","value":"Included"},{"label":"Classroom access","value":"Included"},{"label":"Tutor-created notes","value":"Included"},{"label":"Delivery","value":"Online or in person"}]'),
        ('Structured Coaching', 'A plan and the topics that matter most', 12, 150000, 2, false,
          '[{"label":"Guided end-of-chapter practice","value":"Planned practice"},{"label":"Personal study plan","value":"Initial plan"},{"label":"Topic teaching","value":"Agreed topic priorities"},{"label":"Progress and accountability","value":"Scheduled review"},{"label":"Concept clarification","value":"Included"},{"label":"Session action points","value":"Included"},{"label":"Real-world finance examples","value":"Included"},{"label":"Mock-result review","value":"Within your hours"},{"label":"Student portal access","value":"Included"},{"label":"Classroom access","value":"Included"},{"label":"Tutor-created notes","value":"Included"},{"label":"Delivery","value":"Online or in person"}]'),
        ('Extended Coaching', 'Broad coverage with regular check-ins', 30, 300000, 3, true,
          '[{"label":"Guided end-of-chapter practice","value":"Planned practice"},{"label":"Personal study plan","value":"Plan + scheduled updates"},{"label":"Topic teaching","value":"Broader agreed coverage"},{"label":"Progress and accountability","value":"Scheduled check-ins"},{"label":"Concept clarification","value":"Included"},{"label":"Session action points","value":"Included"},{"label":"Real-world finance examples","value":"Included"},{"label":"Mock-result review","value":"Within your hours"},{"label":"Student portal access","value":"Included"},{"label":"Classroom access","value":"Included"},{"label":"Tutor-created notes","value":"Included"},{"label":"Delivery","value":"Online or in person"}]'),
        ('Custom', 'Unlimited hours, another pace or place: agreed with you', NULL, NULL, 4, false, '[]')`,
    ],
  },
  {
    // How a package bills ('package' = hours for a total, 'hour' = a rate with no
    // limit, 'month' = a fee with hours each month) and who it is for (exam or
    // university courses). University: hourly and monthly.
    id: "054_package_billing",
    statements: [
      `ALTER TABLE packages
        ADD COLUMN billing text NOT NULL DEFAULT 'package' CHECK (billing IN ('package', 'hour', 'month')),
        ADD COLUMN audience text NOT NULL DEFAULT 'exam' CHECK (audience IN ('exam', 'university'))`,
      `ALTER TABLE packages DROP CONSTRAINT packages_check`,
      `ALTER TABLE packages ADD CONSTRAINT packages_price_check
        CHECK ((price_minor IS NULL AND hours IS NULL) OR (price_minor IS NOT NULL AND (billing = 'hour') = (hours IS NULL)))`,
      `UPDATE services SET units = ARRAY['package', 'hour', 'month'] WHERE code = 'PKG'`,
      `INSERT INTO packages (name, tagline, hours, price_minor, billing, audience, position, featured, features) VALUES
        ('Hourly', 'Pay only for the hours you book', NULL, 10000, 'hour', 'university', 1, false,
          '[{"label":"Concept clarification","value":"Included"},{"label":"Student portal access","value":"Included"},{"label":"Delivery","value":"Online or in person"},{"label":"Study plan","value":""}]'),
        ('Monthly', 'One fixed fee each month', 20, 200000, 'month', 'university', 2, true,
          '[{"label":"Concept clarification","value":"Included"},{"label":"Student portal access","value":"Included"},{"label":"Delivery","value":"Online or in person"},{"label":"Study plan","value":"Monthly plan"}]')`,
    ],
  },
  {
    // Timed mock exams in the student portal (replacing Google Forms mocks).
    // Questions come from an uploaded sheet; an attempt's clock is ends_at, set on
    // start, so a refresh never resets it. One open attempt per student and mock.
    id: "055_mock_exams",
    statements: [
      `CREATE TABLE mock_exams (
        id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        title            text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
        mock_type        text NOT NULL CHECK (mock_type IN ('book', 'topic', 'random', 'full')),
        source           text NOT NULL DEFAULT '' CHECK (char_length(source) <= 120),
        duration_minutes smallint NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
        published        boolean NOT NULL DEFAULT false,
        created_at       timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE mock_questions (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        mock_id     uuid NOT NULL REFERENCES mock_exams (id) ON DELETE CASCADE,
        number      smallint NOT NULL CHECK (number BETWEEN 1 AND 500),
        topic       text NOT NULL CHECK (char_length(topic) BETWEEN 1 AND 80),
        vignette    text NOT NULL DEFAULT '' CHECK (char_length(vignette) <= 20000),
        question    text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 5000),
        option_a    text NOT NULL CHECK (char_length(option_a) BETWEEN 1 AND 2000),
        option_b    text NOT NULL CHECK (char_length(option_b) BETWEEN 1 AND 2000),
        option_c    text NOT NULL CHECK (char_length(option_c) BETWEEN 1 AND 2000),
        correct     char(1) NOT NULL CHECK (correct IN ('A', 'B', 'C')),
        explanation text NOT NULL DEFAULT '' CHECK (char_length(explanation) <= 10000),
        UNIQUE (mock_id, number)
      )`,
      // RESTRICT: a mock students have sat can't be deleted (unpublish it instead).
      `CREATE TABLE mock_attempts (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id    uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        mock_id      uuid NOT NULL REFERENCES mock_exams (id) ON DELETE RESTRICT,
        started_at   timestamptz NOT NULL DEFAULT now(),
        ends_at      timestamptz NOT NULL,
        submitted_at timestamptz,
        score        smallint,
        total        smallint NOT NULL,
        status       text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed'))
      )`,
      `CREATE UNIQUE INDEX mock_attempts_open_idx ON mock_attempts (client_id, mock_id) WHERE status = 'in_progress'`,
      `CREATE INDEX mock_attempts_client_idx ON mock_attempts (client_id, started_at DESC)`,
      `CREATE TABLE mock_responses (
        attempt_id  uuid NOT NULL REFERENCES mock_attempts (id) ON DELETE CASCADE,
        question_id uuid NOT NULL REFERENCES mock_questions (id) ON DELETE CASCADE,
        selected    char(1) CHECK (selected IN ('A', 'B', 'C')),
        flagged     boolean NOT NULL DEFAULT false,
        notes       text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 5000),
        PRIMARY KEY (attempt_id, question_id)
      )`,
    ],
  },
  {
    // Who may see and start a mock: every portal student, those on certain
    // courses (matched against clients.courses), or named clients only.
    // Past attempts stay visible to their student either way.
    id: "056_mock_access",
    statements: [
      `ALTER TABLE mock_exams
        ADD COLUMN audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'course', 'clients')),
        ADD COLUMN courses text[] NOT NULL DEFAULT '{}' CHECK (cardinality(courses) <= 50)`,
      `CREATE TABLE mock_access (
        mock_id   uuid NOT NULL REFERENCES mock_exams (id) ON DELETE CASCADE,
        client_id uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        PRIMARY KEY (mock_id, client_id)
      )`,
      `CREATE INDEX mock_access_client_idx ON mock_access (client_id)`,
    ],
  },
  {
    // Mocks on the exam package cards, after "Topic teaching" (data only; edit in
    // Admin → Pricing). Matched by name; a package that already lists them is left alone.
    id: "057_package_mocks",
    statements: [
      `UPDATE packages SET features = jsonb_insert(jsonb_insert(features, '{3}',
          jsonb_build_object('label', 'Topic mocks', 'value', CASE name WHEN 'Structured Coaching' THEN 'Per book, on request' ELSE 'Per book, tailored to your weak areas' END)),
          '{3}', jsonb_build_object('label', 'Full CFA mocks', 'value', CASE name WHEN 'Structured Coaching' THEN '3 full-length mocks' ELSE '6 full-length mocks' END)),
        updated_at = now()
      WHERE name IN ('Structured Coaching', 'Extended Coaching') AND NOT features @> '[{"label":"Full CFA mocks"}]'`,
    ],
  },
  {
    // A full-syllabus mock sits like the CFA exam: session 1, an optional break, session 2
    // (ends_at is the current session's). break_until is set when session 1 closes.
    id: "058_mock_sessions",
    statements: [
      `ALTER TABLE mock_attempts
        ADD COLUMN session smallint NOT NULL DEFAULT 1 CHECK (session IN (1, 2)),
        ADD COLUMN break_until timestamptz`,
    ],
  },
  {
    // A student can pause a mock: the clock stops (paused_at) and resume adds the paused time to ends_at.
    id: "059_mock_pause",
    statements: [`ALTER TABLE mock_attempts ADD COLUMN paused_at timestamptz`],
  },
  {
    // The bank is mock_questions on its own: a question needs no mock, and mock_items says which
    // questions an assessment uses, in what order. Rows keep their ids, so mock_responses and past
    // results stand; mock_id and number only record where a question first came from. Identical
    // rows (old bank builds copied them) stay separate rows but share content_key: one question in the bank.
    id: "060_question_bank",
    statements: [
      `CREATE FUNCTION mock_question_key(topic text, vignette text, question text, a text, b text, c text, correct text) RETURNS text
        LANGUAGE sql IMMUTABLE AS $fn$ SELECT md5(concat_ws(chr(31), lower(trim(topic)), vignette, question, a, b, c, correct)) $fn$`,
      `ALTER TABLE mock_questions
        ALTER COLUMN mock_id DROP NOT NULL,
        ALTER COLUMN number DROP NOT NULL,
        ADD COLUMN chapter text NOT NULL DEFAULT '' CHECK (char_length(chapter) <= 80),
        ADD COLUMN usage text NOT NULL DEFAULT 'mock' CHECK (usage IN ('practice', 'mock', 'both')),
        ADD COLUMN retired boolean NOT NULL DEFAULT false,
        ADD COLUMN content_key text GENERATED ALWAYS AS (mock_question_key(topic, vignette, question, option_a, option_b, option_c, correct)) STORED`,
      `CREATE INDEX mock_questions_content_idx ON mock_questions (content_key)`,
      `ALTER TABLE mock_questions DROP CONSTRAINT mock_questions_mock_id_fkey`,
      `ALTER TABLE mock_questions ADD CONSTRAINT mock_questions_mock_id_fkey FOREIGN KEY (mock_id) REFERENCES mock_exams (id) ON DELETE SET NULL`,
      // Deferrable so one UPDATE can swap two numbers. question_id cascades only while the old code
      // can still delete rows during the deploy; the repository refuses it.
      `CREATE TABLE mock_items (
        mock_id     uuid NOT NULL REFERENCES mock_exams (id) ON DELETE CASCADE,
        question_id uuid NOT NULL REFERENCES mock_questions (id) ON DELETE CASCADE,
        number      smallint NOT NULL CHECK (number BETWEEN 1 AND 500),
        PRIMARY KEY (mock_id, question_id),
        UNIQUE (mock_id, number) DEFERRABLE INITIALLY IMMEDIATE
      )`,
      `CREATE INDEX mock_items_question_idx ON mock_items (question_id)`,
      `INSERT INTO mock_items (mock_id, question_id, number) SELECT mock_id, id, number FROM mock_questions`,
      `ALTER TABLE mock_exams DROP CONSTRAINT mock_exams_mock_type_check`,
      `ALTER TABLE mock_exams ADD CONSTRAINT mock_exams_mock_type_check CHECK (mock_type IN ('book', 'topic', 'chapter', 'random', 'full'))`,
    ],
  },
  {
    // Who has what, from when, until when: a product ("mocks" or "practice", kept apart) or one mock.
    // Separate from content, so a future payment only writes a row (source 'purchase'). mock_access is
    // copied here and stays until the old code is gone. mock_open_to is the one access rule.
    id: "061_access_grants",
    statements: [
      `CREATE TABLE access_grants (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        product    text CHECK (product IN ('mocks', 'practice')),
        mock_id    uuid REFERENCES mock_exams (id) ON DELETE CASCADE,
        starts_at  timestamptz NOT NULL DEFAULT now(),
        ends_at    timestamptz,
        source     text NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'package', 'purchase')),
        invoice_id uuid REFERENCES invoices (id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((product IS NULL) <> (mock_id IS NULL)),
        CHECK (ends_at IS NULL OR ends_at > starts_at)
      )`,
      `CREATE INDEX access_grants_client_idx ON access_grants (client_id)`,
      `CREATE INDEX access_grants_mock_idx ON access_grants (mock_id)`,
      `INSERT INTO access_grants (client_id, mock_id) SELECT client_id, mock_id FROM mock_access`,
      `CREATE FUNCTION mock_open_to(m mock_exams, client uuid) RETURNS boolean LANGUAGE sql STABLE AS $fn$
        SELECT m.audience = 'all'
          OR (m.audience = 'course' AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client AND m.courses && c.courses))
          OR EXISTS (
            SELECT 1 FROM access_grants g
            WHERE g.client_id = client AND g.starts_at <= now() AND (g.ends_at IS NULL OR g.ends_at > now())
              AND (g.mock_id = m.id OR g.product = CASE WHEN m.mock_type IN ('topic', 'chapter') THEN 'practice' ELSE 'mocks' END)
          )
      $fn$`,
    ],
  },
  {
    // Revision tools. A retake of only what went wrong: question_ids is the attempt's own list (NULL: the
    // whole mock). CFA level on the bank and on assessments, so Level II item sets never mix into a Level I
    // pick. Why each wrong option tempts (why_a/b/c), time per question and sure/guess on each answer.
    // A drill is a mock one student made for themselves (owner_client): open only to them, nowhere else.
    id: "062_mock_revision",
    statements: [
      `ALTER TABLE mock_attempts ADD COLUMN question_ids uuid[] CHECK (cardinality(question_ids) BETWEEN 1 AND 500)`,
      `ALTER TABLE mock_questions
        ADD COLUMN level smallint NOT NULL DEFAULT 1 CHECK (level IN (1, 2)),
        ADD COLUMN why_a text NOT NULL DEFAULT '' CHECK (char_length(why_a) <= 2000),
        ADD COLUMN why_b text NOT NULL DEFAULT '' CHECK (char_length(why_b) <= 2000),
        ADD COLUMN why_c text NOT NULL DEFAULT '' CHECK (char_length(why_c) <= 2000)`,
      `ALTER TABLE mock_exams
        ADD COLUMN level smallint NOT NULL DEFAULT 1 CHECK (level IN (1, 2)),
        ADD COLUMN owner_client uuid REFERENCES clients (id) ON DELETE CASCADE`,
      `CREATE INDEX mock_exams_owner_idx ON mock_exams (owner_client) WHERE owner_client IS NOT NULL`,
      `ALTER TABLE mock_responses
        ADD COLUMN seconds integer NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 86400),
        ADD COLUMN confidence text CHECK (confidence IN ('sure', 'guess'))`,
      `CREATE OR REPLACE FUNCTION mock_open_to(m mock_exams, client uuid) RETURNS boolean LANGUAGE sql STABLE AS $fn$
        SELECT m.owner_client = client OR (m.owner_client IS NULL AND (
          m.audience = 'all'
          OR (m.audience = 'course' AND EXISTS (SELECT 1 FROM clients c WHERE c.id = client AND m.courses && c.courses))
          OR EXISTS (
            SELECT 1 FROM access_grants g
            WHERE g.client_id = client AND g.starts_at <= now() AND (g.ends_at IS NULL OR g.ends_at > now())
              AND (g.mock_id = m.id OR g.product = CASE WHEN m.mock_type IN ('topic', 'chapter') THEN 'practice' ELSE 'mocks' END)
          )
        ))
      $fn$`,
    ],
  },
  {
    // The owner's mock activity page: a finished attempt is news until the owner marks it seen.
    // Attempts already closed count as seen, so the badge starts at zero.
    id: "063_mock_seen",
    statements: [`ALTER TABLE mock_attempts ADD COLUMN seen_at timestamptz`, `UPDATE mock_attempts SET seen_at = now() WHERE status = 'completed'`],
  },
  {
    // WhatsApp: "mock" when the owner gives a student a mock, "manual" for the owner's own messages.
    id: "064_whatsapp_kinds",
    statements: [
      `ALTER TABLE whatsapp_messages DROP CONSTRAINT whatsapp_messages_kind_check`,
      `ALTER TABLE whatsapp_messages ADD CONSTRAINT whatsapp_messages_kind_check CHECK (kind IN ('intro', 'number', 'booking', 'reminder', 'invoice', 'receipt', 'overdue', 'class', 'nudge', 'mock', 'manual'))`,
    ],
  },
  {
    // A portal booking waits here for the owner's approval; only then is it booked on Cal.com (one email,
    // the confirmation). A waiting request holds its time: two can never overlap (the EXCLUDE).
    id: "065_session_requests",
    statements: [
      `CREATE TABLE session_requests (
        id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id   uuid NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
        starts_at   timestamptz NOT NULL,
        ends_at     timestamptz NOT NULL CHECK (ends_at > starts_at),
        time_zone   text NOT NULL,
        course      text NOT NULL CHECK (char_length(course) <= 500),
        mode        text NOT NULL CHECK (mode IN ('online', 'in_person')),
        address     text NOT NULL DEFAULT '' CHECK (char_length(address) <= 200),
        summary     text NOT NULL CHECK (char_length(summary) <= 2000),
        status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'cancelled')),
        booking_uid text,
        reason      text NOT NULL DEFAULT '' CHECK (char_length(reason) <= 300),
        created_at  timestamptz NOT NULL DEFAULT now(),
        decided_at  timestamptz,
        EXCLUDE USING gist (tstzrange(starts_at, ends_at) WITH &&) WHERE (status = 'pending')
      )`,
      `CREATE INDEX session_requests_client ON session_requests (client_id, starts_at)`,
    ],
  },
  {
    // A student moving a confirmed session asks too: the Cal.com booking (reschedule_of) stays until the
    // owner approves the new time. One waiting move per booking.
    id: "066_request_reschedule",
    statements: [
      `ALTER TABLE session_requests ADD COLUMN reschedule_of text CHECK (char_length(reschedule_of) <= 64)`,
      `CREATE UNIQUE INDEX session_requests_one_move ON session_requests (reschedule_of) WHERE status = 'pending' AND reschedule_of IS NOT NULL`,
    ],
  },
  {
    // FRM Part I joins the free Question Bank as level 4 (1–3 stay CFA Levels I–III);
    // its four topics are slugs like the CFA ones, so the topic check already fits.
    id: "067_frm_questions",
    statements: [
      `ALTER TABLE cfa_questions DROP CONSTRAINT cfa_questions_level_check`,
      `ALTER TABLE cfa_questions ADD CONSTRAINT cfa_questions_level_check CHECK (level IN (1, 2, 3, 4))`,
    ],
  },
  {
    // No student answer is lost. Every change of a mock answer is kept in mock_response_history (whatever wrote
    // it), so any answer can be put back. Time per question never goes down: an old screen can't wipe it.
    // mock_attempts.screen: the one screen allowed to save an open attempt; opening it elsewhere takes it over.
    id: "068_answer_safety",
    statements: [
      `ALTER TABLE mock_attempts ADD COLUMN screen uuid`,
      `CREATE TABLE mock_response_history (
        id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        attempt_id   uuid NOT NULL REFERENCES mock_attempts (id) ON DELETE CASCADE,
        question_id  uuid NOT NULL,
        old_selected char(1),
        new_selected char(1),
        old_seconds  integer,
        new_seconds  integer,
        changed_at   timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX mock_response_history_attempt_idx ON mock_response_history (attempt_id, question_id, changed_at)`,
      `CREATE FUNCTION mock_responses_keep_seconds() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        NEW.seconds := GREATEST(OLD.seconds, NEW.seconds);
        RETURN NEW;
      END
      $fn$`,
      `CREATE TRIGGER mock_responses_keep_seconds BEFORE UPDATE ON mock_responses FOR EACH ROW EXECUTE FUNCTION mock_responses_keep_seconds()`,
      `CREATE FUNCTION mock_responses_log() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          INSERT INTO mock_response_history (attempt_id, question_id, old_selected, new_selected, old_seconds, new_seconds)
          VALUES (NEW.attempt_id, NEW.question_id, OLD.selected, NEW.selected, OLD.seconds, NEW.seconds);
        ELSE
          INSERT INTO mock_response_history (attempt_id, question_id, new_selected, new_seconds)
          VALUES (NEW.attempt_id, NEW.question_id, NEW.selected, NEW.seconds);
        END IF;
        RETURN NULL;
      END
      $fn$`,
      `CREATE TRIGGER mock_responses_log_insert AFTER INSERT ON mock_responses FOR EACH ROW WHEN (NEW.selected IS NOT NULL) EXECUTE FUNCTION mock_responses_log()`,
      `CREATE TRIGGER mock_responses_log_update AFTER UPDATE ON mock_responses FOR EACH ROW WHEN (OLD.selected IS DISTINCT FROM NEW.selected) EXECUTE FUNCTION mock_responses_log()`,
    ],
  },
  {
    // A batch's portal access ends right after its exam: access_ends, or a week after exam_date (the sitting's
    // window) when unset. Past it, that course no longer counts for the student (client_live_courses): no mocks,
    // no class material; past results stay readable. Moving the student to a later batch brings it back.
    id: "069_batch_access",
    statements: [
      `ALTER TABLE batches ADD COLUMN access_ends date`,
      `CREATE FUNCTION batch_access_ends(b batches) RETURNS date LANGUAGE sql IMMUTABLE AS $fn$
        SELECT COALESCE(b.access_ends, b.exam_date + 7)
      $fn$`,
      `CREATE FUNCTION client_live_courses(client uuid) RETURNS text[] LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE(array_agg(x), '{}') FROM clients c CROSS JOIN LATERAL unnest(c.courses) AS x
        WHERE c.id = client AND NOT EXISTS (
          SELECT 1 FROM client_batches cb JOIN batches b ON b.course = cb.course AND b.label = cb.label
          WHERE cb.client_id = client AND cb.course = x AND batch_access_ends(b) < current_date
        )
      $fn$`,
      `CREATE OR REPLACE FUNCTION mock_open_to(m mock_exams, client uuid) RETURNS boolean LANGUAGE sql STABLE AS $fn$
        SELECT (m.owner_client = client AND cardinality(client_live_courses(client)) > 0) OR (m.owner_client IS NULL AND (
          (m.audience = 'all' AND cardinality(client_live_courses(client)) > 0)
          OR (m.audience = 'course' AND m.courses && client_live_courses(client))
          OR EXISTS (
            SELECT 1 FROM access_grants g
            WHERE g.client_id = client AND g.starts_at <= now() AND (g.ends_at IS NULL OR g.ends_at > now())
              AND (g.mock_id = m.id OR g.product = CASE WHEN m.mock_type IN ('topic', 'chapter') THEN 'practice' ELSE 'mocks' END)
          )
        ))
      $fn$`,
    ],
  },
  {
    // The study calendar: a student may move their own topics and tick them done. When they last did,
    // so admin shows "Moved by student"; the owner saving the topic clears it.
    id: "070_study_plan_student",
    statements: [`ALTER TABLE study_plan_items ADD COLUMN student_changed_at timestamptz`],
  },
  {
    // Each student picks their own exam day inside their batch's window (CFA sittings run over several days);
    // their portal then closes 5 days after it. Not picked: the batch rule (069). The owner's batch date can
    // only extend it. Clamped here too, so a student can't stretch access by picking a late day.
    id: "071_student_exam_date",
    statements: [
      `ALTER TABLE client_batches ADD COLUMN exam_date date`,
      `CREATE FUNCTION batch_access_ends(cb client_batches, b batches) RETURNS date LANGUAGE sql IMMUTABLE AS $fn$
        SELECT CASE WHEN cb.exam_date IS NULL THEN batch_access_ends(b)
          ELSE GREATEST(LEAST(GREATEST(cb.exam_date, b.exam_date - 14), b.exam_date + 21) + 5, b.access_ends) END
      $fn$`,
      `CREATE OR REPLACE FUNCTION client_live_courses(client uuid) RETURNS text[] LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE(array_agg(x), '{}') FROM clients c CROSS JOIN LATERAL unnest(c.courses) AS x
        WHERE c.id = client AND NOT EXISTS (
          SELECT 1 FROM client_batches cb JOIN batches b ON b.course = cb.course AND b.label = cb.label
          WHERE cb.client_id = client AND cb.course = x AND batch_access_ends(cb, b) < current_date
        )
      $fn$`,
    ],
  },
  {
    // Plan items over a range (start_on..due_on, "Books 1–2 in November") and scheduled mocks (mock_id):
    // the owner sets them in the diagnostic; the student's calendar shows a band, or a Start for the mock.
    id: "072_study_plan_ranges",
    statements: [
      `ALTER TABLE study_plan_items ADD COLUMN start_on date,
        ADD COLUMN mock_id uuid REFERENCES mock_exams (id) ON DELETE SET NULL,
        ADD CONSTRAINT study_plan_items_range_check CHECK (start_on IS NULL OR (due_on IS NOT NULL AND start_on < due_on))`,
    ],
  },
  {
    // A student who'd rather not see the days to exam hides the countdown on every device.
    id: "073_hide_exam_countdown",
    statements: [`ALTER TABLE clients ADD COLUMN hide_exam_countdown boolean NOT NULL DEFAULT false`],
  },
  {
    // Bank tags, none of them part of content_key, so they stay editable once a question is sat: where it came
    // from (source, e.g. "FIP 2025 MOCK S1 - Mock 1"), the exam sitting ("2025 S1"), difficulty, and kind
    // (fundamental: theory; formula: a calculation). '' is untagged. A "builder" grant lets a student make
    // their own sets from the bank with these filters; nobody has one until the owner grants it.
    id: "074_bank_tags",
    statements: [
      `ALTER TABLE mock_questions
        ADD COLUMN source     text NOT NULL DEFAULT '' CHECK (char_length(source) <= 120),
        ADD COLUMN session    text NOT NULL DEFAULT '' CHECK (session ~ '^([0-9]{4} S[12])?$'),
        ADD COLUMN difficulty text NOT NULL DEFAULT '' CHECK (difficulty IN ('', 'easy', 'medium', 'hard')),
        ADD COLUMN kind       text NOT NULL DEFAULT '' CHECK (kind IN ('', 'fundamental', 'formula'))`,
      `ALTER TABLE access_grants DROP CONSTRAINT access_grants_product_check`,
      `ALTER TABLE access_grants ADD CONSTRAINT access_grants_product_check CHECK (product IN ('mocks', 'practice', 'builder'))`,
    ],
  },
  {
    // A QA (bug-checking) admin: mock design and the question bank only, never client data.
    id: "075_admin_qa_role",
    statements: [
      `ALTER TABLE admin_users DROP CONSTRAINT admin_users_role_check`,
      `ALTER TABLE admin_users ADD CONSTRAINT admin_users_role_check CHECK (role IN ('owner', 'editor', 'qa'))`,
    ],
  },
  {
    // Moving on from a sitting, same account: the student reports their result per sitting (a retake overwrites
    // client_batches, so results live apart), then asks for the next level, a retake or another course. A request
    // opens nothing until the owner approves it. Approving a retake pauses the next level (paused_at): it drops out
    // of client_live_courses like an ended batch, history kept, until it's approved again.
    id: "076_course_moves",
    statements: [
      `CREATE TABLE exam_results (
        client_id   uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course      text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        label       text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
        passed      boolean NOT NULL,
        reported_on date NOT NULL DEFAULT current_date,
        PRIMARY KEY (client_id, course, label)
      )`,
      `CREATE TABLE course_requests (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course     text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        label      text NOT NULL DEFAULT '' CHECK (char_length(label) <= 40),
        retake     boolean NOT NULL DEFAULT false,
        status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
        created_at timestamptz NOT NULL DEFAULT now(),
        decided_at timestamptz
      )`,
      `CREATE UNIQUE INDEX course_requests_pending_key ON course_requests (client_id, course) WHERE status = 'pending'`,
      `ALTER TABLE client_batches ADD COLUMN paused_at timestamptz`,
      `CREATE OR REPLACE FUNCTION client_live_courses(client uuid) RETURNS text[] LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE(array_agg(x), '{}') FROM clients c CROSS JOIN LATERAL unnest(c.courses) AS x
        WHERE c.id = client
          AND NOT EXISTS (SELECT 1 FROM client_batches cb WHERE cb.client_id = client AND cb.course = x AND cb.paused_at IS NOT NULL)
          AND NOT EXISTS (
            SELECT 1 FROM client_batches cb JOIN batches b ON b.course = cb.course AND b.label = cb.label
            WHERE cb.client_id = client AND cb.course = x AND batch_access_ends(cb, b) < current_date
          )
      $fn$`,
      // One copy of the "ended" list the portal reads (was repeated in three queries): ended batches and paused courses.
      `CREATE FUNCTION client_ended_batches(client uuid) RETURNS json LANGUAGE sql STABLE AS $fn$
        SELECT COALESCE(json_agg(json_build_object(
            'course', cb.course, 'label', cb.label, 'paused', cb.paused_at IS NOT NULL,
            'ends', to_char(CASE WHEN b.id IS NULL THEN cb.paused_at::date ELSE LEAST(batch_access_ends(cb, b), COALESCE(cb.paused_at::date, 'infinity')) END, 'YYYY-MM-DD'),
            'examDate', to_char(b.exam_date, 'YYYY-MM-DD')
          ) ORDER BY cb.course), '[]')
        FROM clients c JOIN client_batches cb ON cb.client_id = c.id AND cb.course = ANY(c.courses)
        LEFT JOIN batches b ON b.course = cb.course AND b.label = cb.label
        WHERE c.id = client AND (cb.paused_at IS NOT NULL OR (b.id IS NOT NULL AND batch_access_ends(cb, b) < current_date))
      $fn$`,
    ],
  },
  {
    // Accountability loop F1–F4. Additive only: three new tables, no existing table, trigger or function touched.
    // Questions, minutes, streaks, freezes and Earn Back are derived, never stored: mock_response_history (068)
    // already dates each answer. study_log is the student's own study time; session_log stays billing's.
    id: "077_accountability",
    statements: [
      `CREATE TABLE study_goals (
        client_id     uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course        text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        level         smallint NOT NULL CHECK (level IN (1, 2, 3)),
        exam_on       date,
        started_on    date NOT NULL,
        target_hours  smallint NOT NULL DEFAULT 300 CHECK (target_hours BETWEEN 20 AND 2000),
        hours_per_day numeric(3,1) NOT NULL CHECK (hours_per_day BETWEEN 0.5 AND 16),
        prior_minutes integer NOT NULL DEFAULT 0 CHECK (prior_minutes BETWEEN 0 AND 120000),
        created_at    timestamptz NOT NULL DEFAULT now(),
        updated_at    timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (client_id, course),
        CHECK (exam_on > started_on)
      )`,
      `CREATE TABLE study_schedules (
        client_id      uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        effective_from timestamptz NOT NULL DEFAULT now(),
        time_zone      text NOT NULL CHECK (char_length(time_zone) BETWEEN 1 AND 64),
        study_days     smallint[] NOT NULL CHECK (cardinality(study_days) BETWEEN 1 AND 7 AND study_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
        PRIMARY KEY (client_id, effective_from)
      )`,
      `CREATE TABLE study_log (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        course     text NOT NULL CHECK (char_length(course) BETWEEN 1 AND 200),
        local_date date NOT NULL,
        minutes    smallint NOT NULL CHECK (minutes BETWEEN 1 AND 480),
        kind       text NOT NULL CHECK (kind IN ('reading', 'video', 'other')),
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE INDEX study_log_client_day_idx ON study_log (client_id, local_date)`,
      `CREATE FUNCTION study_log_day_cap() RETURNS trigger LANGUAGE plpgsql AS $fn$
      BEGIN
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.client_id::text || NEW.local_date::text, 0));
        IF NEW.minutes + COALESCE((SELECT sum(minutes) FROM study_log WHERE client_id = NEW.client_id AND local_date = NEW.local_date AND id <> NEW.id), 0) > 480 THEN
          RAISE EXCEPTION 'study_log: over 8 hours in a day' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END
      $fn$`,
      `CREATE TRIGGER study_log_day_cap BEFORE INSERT OR UPDATE ON study_log FOR EACH ROW EXECUTE FUNCTION study_log_day_cap()`,
    ],
  },
  {
    // Study reminders (D5) and more kinds of logged study. Existing kinds stay valid; a reminder switch per goal,
    // on by default (STOP still works); 'study' is the evening WhatsApp nudge. Additive except the two CHECKs widened.
    id: "078_study_reminders",
    statements: [
      `ALTER TABLE study_log DROP CONSTRAINT study_log_kind_check`,
      `ALTER TABLE study_log ADD CONSTRAINT study_log_kind_check CHECK (kind IN ('reading', 'video', 'lecture', 'eoc', 'revision', 'mock', 'other'))`,
      `ALTER TABLE study_goals ADD COLUMN reminders boolean NOT NULL DEFAULT true`,
      // The Dubai day the evening nudges and the owner's morning list last ran: once a day each.
      `ALTER TABLE whatsapp_link ADD COLUMN study_nudge_on date, ADD COLUMN study_digest_on date`,
      `ALTER TABLE whatsapp_messages DROP CONSTRAINT whatsapp_messages_kind_check`,
      `ALTER TABLE whatsapp_messages ADD CONSTRAINT whatsapp_messages_kind_check CHECK (kind IN ('intro', 'number', 'booking', 'reminder', 'invoice', 'receipt', 'overdue', 'class', 'nudge', 'mock', 'manual', 'study'))`,
    ],
  },
  {
    // The log tracks accuracy, not only minutes: a module, questions attempted/correct, confidence, the biggest error,
    // and on mock days the score by module and the clock time finished. Additive: old rows keep their kind and get NULLs.
    // mock_scores: [{"topic", "correct", "attempted"}, …] on mock days, with attempted/correct holding the totals.
    id: "079_study_log_accuracy",
    statements: [
      `ALTER TABLE study_log DROP CONSTRAINT study_log_kind_check`,
      `ALTER TABLE study_log ADD CONSTRAINT study_log_kind_check CHECK (kind IN ('reading', 'video', 'lecture', 'eoc', 'revision', 'mock', 'other', 'masterclass', 'questions', 'test', 'review'))`,
      `ALTER TABLE study_log
        ADD COLUMN topic       text CHECK (char_length(topic) BETWEEN 1 AND 120),
        ADD COLUMN attempted   smallint CHECK (attempted BETWEEN 1 AND 1000),
        ADD COLUMN correct     smallint CHECK (correct >= 0),
        ADD COLUMN confidence  smallint CHECK (confidence BETWEEN 1 AND 5),
        ADD COLUMN error_note  text CHECK (char_length(error_note) BETWEEN 1 AND 200),
        ADD COLUMN finished_at time,
        ADD COLUMN mock_scores jsonb CHECK (jsonb_typeof(mock_scores) = 'array'),
        ADD CONSTRAINT study_log_score_check CHECK ((attempted IS NULL) = (correct IS NULL) AND correct <= attempted)`,
    ],
  },
  {
    // WhatsApp groups a student turned off in the portal (WhatsAppChoices). Payment messages can't be turned off.
    id: "080_whatsapp_choices",
    statements: [
      `ALTER TABLE clients ADD COLUMN whatsapp_muted text[] NOT NULL DEFAULT '{}' CHECK (whatsapp_muted <@ ARRAY['study', 'booking', 'class']::text[])`,
    ],
  },
  {
    // CFA Level II syllabus (src/domains/curriculum): the syllabus itself, a student's mark on each LOS, and the
    // reading a study log entry was for. Ids carry level and year ("L2.2027.19d"). Additive: old log rows keep a
    // NULL reading. No mark row = not started; a mark with no confidence and no ask is deleted, not kept.
    // curricula holds CFA Institute's LOS text, so it's never in this public repo: the owner uploads it with
    // `node scripts/curriculum/extract-cfa-l2.mts --sql` (one INSERT … ON CONFLICT for the query editor).
    id: "081_los_progress",
    statements: [
      `CREATE TABLE curricula (
        id         text PRIMARY KEY CHECK (id ~ '^L[1-3][.][0-9]{4}$'),
        data       jsonb NOT NULL CHECK (jsonb_typeof(data -> 'readings') = 'array' AND jsonb_typeof(data -> 'subjects') = 'array'),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
      `CREATE TABLE student_los_progress (
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        los_id     text NOT NULL CHECK (los_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}[a-z]$'),
        confidence text CHECK (confidence IN ('weak', 'building', 'strong')),
        ask        boolean NOT NULL DEFAULT false,
        note       text CHECK (char_length(note) BETWEEN 1 AND 120),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (client_id, los_id),
        CHECK (confidence IS NOT NULL OR ask),
        CHECK (note IS NULL OR ask)
      )`,
      `CREATE INDEX student_los_progress_ask_idx ON student_los_progress (updated_at) WHERE ask`,
      `ALTER TABLE study_log ADD COLUMN reading_id text CHECK (reading_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}$')`,
    ],
  },
  {
    // How many end-of-chapter questions a reading has, typed once by the student from their book (the outlines
    // don't say). Done comes from the study log (kind 'eoc' on that reading_id), so only the total is stored.
    id: "082_reading_eoc",
    statements: [
      `CREATE TABLE student_reading_progress (
        client_id  uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        reading_id text NOT NULL CHECK (reading_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}$'),
        eoc_total  smallint NOT NULL CHECK (eoc_total BETWEEN 1 AND 999),
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (client_id, reading_id)
      )`,
    ],
  },
  {
    // Level III written answers. A bank row is a multiple-choice question ('mc') or one part of a constructed-response
    // case ('cr'): the vignette is the case, question the part's prompt, explanation the guideline answer, template the
    // answer box printed under the prompt, points what the part is worth. A cr row has no options and no key.
    // The student's typed answer lives on mock_responses; awarded/marking/marked_by hold the mark (marking: Claude's
    // draft, kept beside the owner's final), and marks_released_at is when the attempt's marks were shown to the student.
    // score/total on mock_attempts stay multiple-choice only.
    id: "083_written_answers",
    statements: [
      `ALTER TABLE mock_questions
        ADD COLUMN format text NOT NULL DEFAULT 'mc' CHECK (format IN ('mc', 'cr')),
        ADD COLUMN points smallint NOT NULL DEFAULT 0,
        ADD COLUMN template text NOT NULL DEFAULT '' CHECK (char_length(template) <= 10000),
        ALTER COLUMN correct DROP NOT NULL,
        DROP CONSTRAINT mock_questions_correct_check,
        DROP CONSTRAINT mock_questions_option_a_check,
        DROP CONSTRAINT mock_questions_option_b_check,
        DROP CONSTRAINT mock_questions_option_c_check,
        DROP CONSTRAINT mock_questions_explanation_check,
        DROP CONSTRAINT IF EXISTS mock_questions_level_check`,
      `ALTER TABLE mock_questions
        ADD CONSTRAINT mock_questions_level_check CHECK (level IN (1, 2, 3)),
        ADD CONSTRAINT mock_questions_explanation_check CHECK (char_length(explanation) <= 30000),
        ADD CONSTRAINT mock_questions_format_shape CHECK (
          (format = 'mc' AND correct IN ('A', 'B', 'C') AND points = 0
            AND char_length(option_a) BETWEEN 1 AND 2000 AND char_length(option_b) BETWEEN 1 AND 2000 AND char_length(option_c) BETWEEN 1 AND 2000)
          OR (format = 'cr' AND correct IS NULL AND points BETWEEN 1 AND 60 AND option_a = '' AND option_b = '' AND option_c = '')
        )`,
      `ALTER TABLE mock_exams DROP CONSTRAINT IF EXISTS mock_exams_level_check`,
      `ALTER TABLE mock_exams ADD CONSTRAINT mock_exams_level_check CHECK (level IN (1, 2, 3))`,
      `ALTER TABLE mock_responses
        ADD COLUMN answer text NOT NULL DEFAULT '' CHECK (char_length(answer) <= 20000),
        ADD COLUMN awarded numeric(4, 1) CHECK (awarded >= 0),
        ADD COLUMN marking jsonb,
        ADD COLUMN marked_by text CHECK (marked_by IN ('claude', 'owner'))`,
      `ALTER TABLE mock_attempts ADD COLUMN marks_released_at timestamptz`,
    ],
  },
  {
    // The lecture ledger: one row per lecture taught, booked or cancelled, from Cal.com (source 'calendar', keyed by the
    // booking uid so syncing twice changes nothing) or typed by the owner ('manual', e.g. a past lecture for a student
    // with no booking). minutes = the owner's correction if any, else Cal.com's length. The rate is copied onto the row and
    // frozen once the lecture is delivered, so a later price change only affects later lectures. state: unbilled ->
    // on_proforma -> invoiced; covered = included in a monthly fee or package, never billed per lecture. A change in
    // Cal.com after a lecture is billed sets needs_review; billed rows are never silently edited (billed_* = what was billed).
    id: "084_lectures",
    statements: [
      `CREATE TABLE lectures (
        id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id        uuid NOT NULL REFERENCES clients (id) ON DELETE RESTRICT,
        source           text NOT NULL CHECK (source IN ('calendar', 'manual')),
        booking_uid      text CHECK (char_length(booking_uid) <= 100),
        session_log_id   uuid REFERENCES session_log (id) ON DELETE SET NULL,
        kind             text NOT NULL DEFAULT 'one_on_one' CHECK (kind IN ('one_on_one', 'group')),
        course           text NOT NULL DEFAULT '' CHECK (char_length(course) <= 120),
        starts_at        timestamptz NOT NULL,
        delivery         text NOT NULL CHECK (delivery IN ('scheduled', 'delivered', 'cancelled', 'no_show')),
        calendar_minutes integer CHECK (calendar_minutes BETWEEN 0 AND 600),
        minutes_override integer CHECK (minutes_override BETWEEN 0 AND 600),
        billing          text NOT NULL DEFAULT 'per_lecture' CHECK (billing IN ('per_lecture', 'covered', 'free')),
        bill_cancelled   boolean NOT NULL DEFAULT false,
        rate_minor       integer CHECK (rate_minor >= 0),
        rate_unit        text CHECK (rate_unit IN ('hour', 'session')),
        currency         text CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        rate_frozen      boolean NOT NULL DEFAULT false,
        amount_minor     integer CHECK (amount_minor >= 0),
        amount_custom    boolean NOT NULL DEFAULT false,
        state            text NOT NULL DEFAULT 'unbilled' CHECK (state IN ('unbilled', 'on_proforma', 'invoiced', 'written_off', 'covered', 'void')),
        document_id      uuid REFERENCES invoices (id) ON DELETE SET NULL,
        billed_minutes   integer,
        billed_delivery  text,
        needs_review     text CHECK (char_length(needs_review) <= 200),
        note             text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
        created_at       timestamptz NOT NULL DEFAULT now(),
        updated_at       timestamptz NOT NULL DEFAULT now(),
        CHECK (source = 'manual' OR booking_uid IS NOT NULL),
        CHECK (minutes_override IS NOT NULL OR calendar_minutes IS NOT NULL)
      )`,
      `CREATE UNIQUE INDEX lectures_client_booking_key ON lectures (client_id, booking_uid) WHERE booking_uid IS NOT NULL`,
      `CREATE UNIQUE INDEX lectures_session_log_key ON lectures (session_log_id) WHERE session_log_id IS NOT NULL`,
      `CREATE INDEX lectures_client_start_idx ON lectures (client_id, starts_at)`,
      `CREATE INDEX lectures_state_idx ON lectures (state)`,
      `CREATE TABLE lecture_events (
        id         bigserial PRIMARY KEY,
        lecture_id uuid NOT NULL REFERENCES lectures (id) ON DELETE CASCADE,
        at         timestamptz NOT NULL DEFAULT now(),
        actor      text NOT NULL,
        kind       text NOT NULL,
        detail     jsonb NOT NULL DEFAULT '{}'::jsonb
      )`,
      `CREATE INDEX lecture_events_lecture_idx ON lecture_events (lecture_id, at)`,
      // go_live: nothing before this Dubai date is loaded. It defaults to the day this migration runs.
      `CREATE TABLE billing_settings (
        id              boolean PRIMARY KEY DEFAULT true CHECK (id),
        go_live         date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Dubai')::date,
        last_sync_at    timestamptz,
        last_sync_error text
      )`,
      `INSERT INTO billing_settings (id) VALUES (true)`,
    ],
  },
  {
    // Proforma invoices: a request for payment, not booked anywhere. Paying one issues the real invoice (related_id points
    // back at the proforma; the existing one-live-invoice-per-related_id index stops a double click making two) and its receipt.
    id: "085_proforma",
    statements: [
      `ALTER TABLE invoices DROP CONSTRAINT invoices_doc_type_check`,
      `ALTER TABLE invoices ADD CONSTRAINT invoices_doc_type_check CHECK (doc_type IN ('invoice', 'receipt', 'quote', 'credit_note', 'proforma'))`,
      `CREATE SEQUENCE proforma_number_seq`,
    ],
  },
  {
    // A lecture can name the catalogue service it is for (its code and name print on the proforma, its price is the fallback rate).
    id: "086_lecture_service",
    statements: [`ALTER TABLE lectures ADD COLUMN service_id uuid REFERENCES services (id) ON DELETE SET NULL`],
  },
  {
    // A group lecture: how many students share the group rate (the proforma says "group, N students" like the invoice form does).
    id: "087_lecture_group_size",
    statements: [`ALTER TABLE lectures ADD COLUMN group_size smallint CHECK (group_size IS NULL OR group_size BETWEEN 2 AND 50)`],
  },
  {
    // The books: a double-entry journal. Entries are written once by the app from invoices, credit notes and payments, never edited,
    // and every entry must balance (debits = credits), enforced here so no code path can break it.
    id: "088_journal",
    statements: [
      // The chart of accounts (same conventions as PortX's): 5-digit codes, class by first digit (1 asset, 2 liability, 3 equity, 4 revenue, 5 expense),
      // summary accounts never take postings, accounts are switched off, never deleted, and an inactive account rejects new lines.
      `CREATE TABLE journal_accounts (
        code       text PRIMARY KEY CHECK (code ~ '^[1-5][0-9]{4}$'),
        name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
        kind       text NOT NULL CHECK (kind IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
        dr_normal  boolean NOT NULL,
        is_summary boolean NOT NULL DEFAULT false,
        parent     text REFERENCES journal_accounts (code),
        is_active  boolean NOT NULL DEFAULT true,
        CHECK (left(code, 1) = CASE kind WHEN 'asset' THEN '1' WHEN 'liability' THEN '2' WHEN 'equity' THEN '3' WHEN 'revenue' THEN '4' ELSE '5' END)
      )`,
      `INSERT INTO journal_accounts (code, name, kind, dr_normal, is_summary, parent) VALUES
        ('10000', 'Assets', 'asset', true, true, NULL),
        ('11001', 'Bank account', 'asset', true, false, '10000'),
        ('11002', 'Cash in hand', 'asset', true, false, '10000'),
        ('12000', 'Accounts receivable (students)', 'asset', true, false, '10000'),
        ('20000', 'Liabilities', 'liability', false, true, NULL),
        ('21000', 'Student credit (paid in advance)', 'liability', false, false, '20000'),
        ('22000', 'Deferred revenue (packages paid ahead)', 'liability', false, false, '20000'),
        ('30000', 'Equity', 'equity', false, true, NULL),
        ('31000', 'Owner capital', 'equity', false, false, '30000'),
        ('32000', 'Owner drawings', 'equity', true, false, '30000'),
        ('33000', 'Retained earnings', 'equity', false, false, '30000'),
        ('40000', 'Revenue', 'revenue', false, true, NULL),
        ('41000', 'Tutoring fees', 'revenue', false, false, '40000'),
        ('42000', 'Materials and other income', 'revenue', false, false, '40000'),
        ('50000', 'Expenses', 'expense', true, true, NULL),
        ('51000', 'Instructor pay', 'expense', true, false, '50000'),
        ('52000', 'Software and tools', 'expense', true, false, '50000'),
        ('53000', 'Marketing', 'expense', true, false, '50000'),
        ('54000', 'Bank and payment fees', 'expense', true, false, '50000'),
        ('55000', 'Other expenses', 'expense', true, false, '50000')`,
      `CREATE TABLE journal_entries (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        entry_date date NOT NULL,
        source     text NOT NULL CHECK (source IN ('invoice', 'credit_note', 'payment')),
        source_id  uuid NOT NULL,
        kind       text NOT NULL CHECK (kind IN ('post', 'reversal')),
        client_id  uuid REFERENCES clients (id) ON DELETE SET NULL,
        currency   text NOT NULL CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        memo       text NOT NULL DEFAULT '' CHECK (char_length(memo) <= 200),
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (source, source_id, kind)
      )`,
      `CREATE INDEX journal_entries_date_idx ON journal_entries (entry_date)`,
      `CREATE INDEX journal_entries_client_idx ON journal_entries (client_id)`,
      `CREATE TABLE journal_lines (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        entry_id     uuid NOT NULL REFERENCES journal_entries (id) ON DELETE CASCADE,
        account      text NOT NULL REFERENCES journal_accounts (code),
        debit_minor  integer NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
        credit_minor integer NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
        CHECK ((debit_minor > 0) <> (credit_minor > 0))
      )`,
      `CREATE INDEX journal_lines_entry_idx ON journal_lines (entry_id)`,
      `CREATE FUNCTION journal_check_balanced() RETURNS trigger LANGUAGE plpgsql AS $fn$
        BEGIN
          IF (SELECT COALESCE(SUM(debit_minor), 0) <> COALESCE(SUM(credit_minor), 0) FROM journal_lines WHERE entry_id = NEW.entry_id) THEN
            RAISE EXCEPTION 'journal entry % does not balance', NEW.entry_id;
          END IF;
          RETURN NULL;
        END
      $fn$`,
      `CREATE CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT ON journal_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION journal_check_balanced()`,
      `CREATE FUNCTION journal_check_account() RETURNS trigger LANGUAGE plpgsql AS $fn$
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM journal_accounts WHERE code = NEW.account AND NOT is_summary AND is_active) THEN
            RAISE EXCEPTION 'account % cannot take postings (summary or inactive)', NEW.account;
          END IF;
          RETURN NEW;
        END
      $fn$`,
      `CREATE TRIGGER journal_lines_account BEFORE INSERT ON journal_lines FOR EACH ROW EXECUTE FUNCTION journal_check_account()`,
      `CREATE FUNCTION journal_no_edit() RETURNS trigger LANGUAGE plpgsql AS $fn$
        BEGIN
          RAISE EXCEPTION 'the journal is never edited: post a reversal instead';
        END
      $fn$`,
      `CREATE TRIGGER journal_lines_no_edit BEFORE UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION journal_no_edit()`,
      `CREATE TRIGGER journal_entries_no_edit BEFORE UPDATE ON journal_entries FOR EACH ROW EXECUTE FUNCTION journal_no_edit()`,
    ],
  },
  {
    // The sync runs at admin login and on "Sync now" only, so what needs the owner after it (possible duplicates, bookings from non-clients) is kept; and the usual price per student of a group lecture.
    id: "089_billing_attention",
    statements: [
      `ALTER TABLE billing_settings
        ADD COLUMN attention jsonb NOT NULL DEFAULT '{"duplicates":[],"unmatched":[]}',
        ADD COLUMN group_rate_minor integer NOT NULL DEFAULT 10000 CHECK (group_rate_minor > 0)`,
    ],
  },
  {
    // A group lecture billed to one student who brought others: how many people that student pays for (the rate is per student).
    id: "090_lecture_party_size",
    statements: [`ALTER TABLE lectures ADD COLUMN party_size smallint NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 50)`],
  },
  {
    // Revenue when the lecture is taught: a lecture is a journal source. A source whose amount changed is reversed and posted again, so an entry has a revision.
    // Cancellation fees get their own revenue account, and the owner's own costs (petrol, meals) their own expense accounts.
    id: "091_journal_lectures",
    statements: [
      `ALTER TABLE journal_entries ADD COLUMN revision smallint NOT NULL DEFAULT 1 CHECK (revision >= 1)`,
      `ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_source_source_id_kind_key`,
      `ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_source_revision_key UNIQUE (source, source_id, kind, revision)`,
      `ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_source_check`,
      `ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_source_check CHECK (source IN ('invoice', 'credit_note', 'payment', 'lecture'))`,
      `INSERT INTO journal_accounts (code, name, kind, dr_normal, is_summary, parent) VALUES
        ('41900', 'Cancellation fees and expired hours', 'revenue', false, false, '40000'),
        ('56000', 'Travel and fuel', 'expense', true, false, '50000'),
        ('57000', 'Meals and entertainment', 'expense', true, false, '50000')`,
    ],
  },
  {
    // Money received from a student on account, not against one invoice: the payment belongs to the student (and a currency), its receipt is a plain receipt.
    id: "092_on_account_payments",
    statements: [
      `ALTER TABLE invoice_payments ALTER COLUMN invoice_id DROP NOT NULL`,
      `ALTER TABLE invoice_payments
        ADD COLUMN client_id uuid REFERENCES clients (id) ON DELETE RESTRICT,
        ADD COLUMN currency  text CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR'))`,
      `ALTER TABLE invoice_payments ADD CONSTRAINT invoice_payments_owner_check CHECK (invoice_id IS NOT NULL OR (client_id IS NOT NULL AND currency IS NOT NULL))`,
      `CREATE INDEX invoice_payments_client_idx ON invoice_payments (client_id) WHERE client_id IS NOT NULL`,
    ],
  },
  {
    // The owner's own costs (petrol, meals, software) and drawings, entered by hand and posted like everything else; and a period lock: nothing is
    // dated on or before the closed day, a late change lands on the first open day.
    id: "093_expenses_and_lock",
    statements: [
      `CREATE TABLE expenses (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        spent_on     date NOT NULL,
        kind         text NOT NULL DEFAULT 'expense' CHECK (kind IN ('expense', 'drawing')),
        account      text NOT NULL REFERENCES journal_accounts (code),
        amount_minor integer NOT NULL CHECK (amount_minor > 0),
        currency     text NOT NULL DEFAULT 'AED' CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        paid_from    text NOT NULL CHECK (paid_from IN ('bank', 'cash', 'owner')),
        note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 120),
        created_at   timestamptz NOT NULL DEFAULT now(),
        CHECK ((kind = 'drawing' AND account = '32000' AND paid_from <> 'owner') OR (kind = 'expense' AND left(account, 1) = '5'))
      )`,
      `CREATE INDEX expenses_spent_idx ON expenses (spent_on DESC)`,
      `ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_source_check`,
      `ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_source_check CHECK (source IN ('invoice', 'credit_note', 'payment', 'lecture', 'expense'))`,
      `ALTER TABLE billing_settings ADD COLUMN closed_through date`,
      `CREATE FUNCTION journal_check_period() RETURNS trigger LANGUAGE plpgsql AS $fn$
        BEGIN
          IF NEW.entry_date <= (SELECT closed_through FROM billing_settings LIMIT 1) THEN
            RAISE EXCEPTION 'the period up to % is closed', (SELECT closed_through FROM billing_settings LIMIT 1);
          END IF;
          RETURN NEW;
        END
      $fn$`,
      `CREATE TRIGGER journal_entries_period BEFORE INSERT ON journal_entries FOR EACH ROW EXECUTE FUNCTION journal_check_period()`,
    ],
  },
  {
    // Packages and monthly fees sold through "Apply package": the sale is a liability (Deferred revenue) until the hours are taught or lapse.
    // Older agreements stay as they were (their invoices booked them), so nothing is counted twice.
    id: "094_package_deferral",
    statements: [
      `ALTER TABLE client_agreements ADD COLUMN defer_revenue boolean NOT NULL DEFAULT false`,
      `ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_source_check`,
      `ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_source_check CHECK (source IN ('invoice', 'credit_note', 'payment', 'lecture', 'expense', 'package', 'release', 'expiry'))`,
    ],
  },
  {
    // Rent for the room used for teaching is a business cost. (Family support sent home is the owner's drawing, not an expense.)
    id: "095_rent_account",
    statements: [`INSERT INTO journal_accounts (code, name, kind, dr_normal, is_summary, parent) VALUES ('58000', 'Rent (room used for teaching)', 'expense', true, false, '50000')`],
  },
  {
    // Money handed back to a student (their credit) and a balance given up on (bad debt) are the owner's own entries, so they have a table of their own.
    // A package replaced early records what became of the hours left: forfeited, credited to the student, or carried onto the new package.
    id: "096_refunds_writeoffs_rollover",
    statements: [
      `CREATE TABLE account_adjustments (
        id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id    uuid NOT NULL REFERENCES clients (id),
        kind         text NOT NULL CHECK (kind IN ('refund', 'write_off')),
        on_date      date NOT NULL,
        amount_minor integer NOT NULL CHECK (amount_minor > 0),
        currency     text NOT NULL CHECK (currency IN ('AED', 'USD', 'PKR', 'GBP', 'EUR')),
        method       text CHECK (method IN ('bank', 'cash')),
        note         text NOT NULL DEFAULT '' CHECK (char_length(note) <= 120),
        created_at   timestamptz NOT NULL DEFAULT now(),
        CHECK ((kind = 'refund' AND method IS NOT NULL) OR (kind = 'write_off' AND method IS NULL))
      )`,
      `CREATE INDEX account_adjustments_client_idx ON account_adjustments (client_id, on_date)`,
      `INSERT INTO journal_accounts (code, name, kind, dr_normal, is_summary, parent) VALUES ('55100', 'Bad debts written off', 'expense', true, false, '50000')`,
      `ALTER TABLE journal_entries DROP CONSTRAINT journal_entries_source_check`,
      `ALTER TABLE journal_entries ADD CONSTRAINT journal_entries_source_check CHECK (source IN ('invoice', 'credit_note', 'payment', 'lecture', 'expense', 'package', 'release', 'expiry', 'refund', 'write_off'))`,
      `ALTER TABLE client_agreements ADD COLUMN lapse text CHECK (lapse IN ('forfeit', 'credit', 'rollover'))`,
      // a package that took over the hours left on the one it replaced: what carries is worked out from that package's own use, so it never goes out of step
      `ALTER TABLE client_agreements ADD COLUMN rolled_from uuid REFERENCES client_agreements (id)`,
    ],
  },
  {
    id: "097_student_passwords",
    // A student may set a password in the portal (scrypt, PasswordHasher); null = Google or the emailed link only.
    statements: [`ALTER TABLE clients ADD COLUMN password_hash text`],
  },
  {
    id: "098_reading_notes",
    // The tutor's class notes on one syllabus reading, shown under it in the student's syllabus. One per reading; body is
    // the mocks' exhibit text (journal markup, $…$ maths, pipe tables, Figure: lines). The tutor's own words, so they can sit
    // in the database like any other content.
    statements: [
      `CREATE TABLE reading_notes (
        reading_id text PRIMARY KEY CHECK (reading_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}$'),
        body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 100000),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    ],
  },
  {
    id: "099_reading_links",
    // Questions and a student's end-of-chapter cases carry their syllabus reading ("L2.2027.19"), not just its title:
    // practice finds its reading by key, a later syllabus year doesn't move old cases, and long reading titles (ESG,
    // Ethics) fit (chapter was capped at 80). A question's reading follows its chapter, set by the database on every
    // insert or edit against the syllabus years the portal uses now; a chapter that matches no reading leaves it null.
    statements: [
      `ALTER TABLE mock_questions DROP CONSTRAINT IF EXISTS mock_questions_chapter_check`,
      `ALTER TABLE mock_questions ADD CONSTRAINT mock_questions_chapter_check CHECK (char_length(chapter) <= 200)`,
      `ALTER TABLE mock_questions ADD COLUMN reading_id text CHECK (reading_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}$')`,
      `ALTER TABLE mock_exams ADD COLUMN reading_id text CHECK (reading_id ~ '^L[1-3][.][0-9]{4}[.][0-9]{1,2}$')`,
      `CREATE INDEX mock_questions_reading ON mock_questions (reading_id) WHERE reading_id IS NOT NULL AND NOT retired`,
      `CREATE INDEX mock_exams_owner_reading ON mock_exams (owner_client, reading_id) WHERE reading_id IS NOT NULL`,
      `CREATE FUNCTION mock_question_reading() RETURNS trigger LANGUAGE plpgsql AS $fn$
       BEGIN
         NEW.reading_id := (
           SELECT c.id || '.' || (r ->> 'n')
           FROM curricula c CROSS JOIN LATERAL jsonb_array_elements(c.data -> 'readings') r
           WHERE c.id IN ('L2.2027', 'L3.2027') AND c.id LIKE 'L' || NEW.level || '.%'
             AND NEW.chapter <> '' AND lower(trim(r ->> 'title')) = lower(trim(NEW.chapter))
           LIMIT 1);
         RETURN NEW;
       END $fn$`,
      `CREATE TRIGGER mock_question_reading BEFORE INSERT OR UPDATE OF chapter, level ON mock_questions
       FOR EACH ROW EXECUTE FUNCTION mock_question_reading()`,
      `UPDATE mock_questions SET chapter = chapter WHERE chapter <> ''`,
      `UPDATE mock_exams SET reading_id = 'L' || level || '.2027.' || substring(title FROM '^EOC · Reading ([0-9]{1,2}) · ')
       WHERE source = 'End of chapter' AND owner_client IS NOT NULL AND level IN (2, 3) AND title ~ '^EOC · Reading [0-9]{1,2} · '`,
    ],
  },
  {
    id: "100_question_asks",
    // "Ask your tutor" on one question (results, mistakes notebook): one open ask per student and question, with an
    // optional note; the tutor clears it on the Tutor Board once covered.
    statements: [
      `CREATE TABLE question_asks (
        client_id   uuid NOT NULL REFERENCES clients (id) ON DELETE CASCADE,
        question_id uuid NOT NULL REFERENCES mock_questions (id) ON DELETE CASCADE,
        note        text CHECK (char_length(note) <= 300),
        created_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (client_id, question_id)
      )`,
    ],
  },
  {
    id: "101_formula_sheets",
    // The tutor's formula sheet for one book (subject) of a syllabus: the same markup as reading notes, printable as one
    // sheet. Uploaded like the notes; the tutor's own selection, so it sits in the database like any other content.
    statements: [
      `CREATE TABLE formula_sheets (
        syllabus_id text NOT NULL CHECK (syllabus_id ~ '^L[1-3][.][0-9]{4}$'),
        subject     text NOT NULL CHECK (subject ~ '^[A-Z]{2,5}$'),
        body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 100000),
        updated_at  timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (syllabus_id, subject)
      )`,
    ],
  },
];

// Explicit fields, not constructor parameter properties: Node runs this file
// with type stripping only, which doesn't support them.
class SchemaMigrator {
  private readonly sql: NeonQueryFunction<false, false>;
  private readonly migrations: Migration[];

  constructor(sql: NeonQueryFunction<false, false>, migrations: Migration[]) {
    this.sql = sql;
    this.migrations = migrations;
  }

  async run(): Promise<void> {
    await this.sql`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    const rows = (await this.sql`SELECT id FROM schema_migrations`) as { id: string }[];
    const applied = new Set(rows.map((row) => row.id));

    const pending = this.migrations.filter((m) => !applied.has(m.id));
    if (pending.length === 0) {
      console.log("Schema is up to date.");
      return;
    }
    for (const migration of pending) {
      await this.sql.transaction([
        ...migration.statements.map((statement) => this.sql.query(statement)),
        this.sql`INSERT INTO schema_migrations (id) VALUES (${migration.id})`,
      ]);
      console.log(`Applied ${migration.id}`);
    }
  }
}

// `npm run db:migrate -- --print 009_articles` prints one migration as a single
// line of SQL to paste into the Vercel/Neon query editor (production has no
// local URL). It also records the migration, so db:migrate later skips it.
const printIndex = process.argv.indexOf("--print");
if (printIndex !== -1) {
  const migration = MIGRATIONS.find((m) => m.id === process.argv[printIndex + 1]);
  if (!migration) {
    console.error(`Unknown migration. Known: ${MIGRATIONS.map((m) => m.id).join(", ")}`);
    process.exit(1);
  }
  const statements = [...migration.statements, `INSERT INTO schema_migrations (id) VALUES ('${migration.id}')`];
  // One line, one statement: the Vercel query editor takes a single line and
  // runs it as one prepared statement. A DO block is a single statement and
  // runs atomically, like the transaction db:migrate uses.
  const body = statements.map((st) => st.replace(/\s*\n\s*/g, " ")).join("; ");
  if (body.includes("$migrate$")) throw new Error("Statement contains the DO block delimiter $migrate$");
  console.log(`DO $migrate$ BEGIN ${body}; END $migrate$`);
  process.exit(0);
}

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Add it to frontend/.env.local (variables: README → Environment).");
  process.exit(1);
}

await new SchemaMigrator(neon(url), MIGRATIONS).run();
