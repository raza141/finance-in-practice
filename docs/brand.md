# Finance in Practice: brand guide

One page that every screen follows: the public website, the student portal, admin, emails and WhatsApp.
Goal: students and clients never have to learn our UI. We use the patterns they already know from
LinkedIn, Google Classroom, Notion and their banking apps, in our own colours.

Tokens live in `frontend/src/app/globals.css` (`@theme`). Never hard-code a hex value in a component.

## 0. Locked

The brand is enforced, not just written down. `frontend/src/core/brand.test.ts` runs with every test run and fails when:

- a class uses a hex value (`bg-[#…]`) instead of a token;
- a Tailwind hue is used that has no job here (only red, emerald, violet, indigo, slate; the admin schedule's per-course colours are the one exception);
- a font is loaded or set anywhere but the root layout (Source Serif 4, Source Sans 3), or a third family appears;
- a core token changes value: canvas #0b1120, surface #151e32, line #24304a, gold #d4af37, quant #f8fafc, ink #f8fafc, muted #aab6c8; and the light and Oxford palettes' key values.

Screens that copy another product's look on purpose (the Google review card, the WhatsApp chat preview, the Google result preview) are listed in the test as exceptions.

**Background**: the website and admin are dark (the student portal is light by default, below): `canvas` navy with the faint finance grid (`bg-grid-lines`; the animated `FinanceBackdrop` only behind the student portal in dark); cards float on it with blur. No photos, gradients or light sections behind content.

**Reading sheet: the Study pages only** (`/student/study/<reading>`, Notes and Practice). Notes are long reading, so the whole page, bar included, is one warm paper colour (#fffdf8, ink #1a2233, never #000 on #fff) with no moving backdrop; the logo uses its navy-lettering artwork. A toolbar row under the title holds Open in syllabus and Print on the left and the reading tools on the right: text size −/+ (16–22px), page colour (Paper, Sepia, Dark) and hide/show contents. The choices stay on the device (`[data-reading]`, `[data-focus]` in `globals.css`). Body stays Source Sans 3, lines at most 68ch. The tutor's markers become callouts (Note, Key point, Caveat: tinted box; Example, Question, Solution: left rule only; book references: a quiet row), drawn with `--reading-rule` and `--reading-callout`, never gold. A Question shows its question with the working behind "Show answer"; a Solution sits behind "Show solution" (both print open). Hiding the contents sets the text a step larger, so the column widens into the room. Printed notes carry the brand: "Finance in Practice" and the reading at the head of each page, the owner, the site, the student's name and the page number at the foot, and a faint diagonal mark.

**Light theme: the whole student portal, by default** (`/student/…`: Home, Sessions, Plan, Study, Mocks, the exam and its revision pages; changed Dec 2026 so reading and practice sit on light). A student can pick dark in the Me menu (and with the sun/moon button in the mock bar and on the mock revision pages); the choice stays on the device (`core/components/layout/PortalTheme.tsx`). The website, landing page and admin are always dark. Light swaps the token values only (`html[data-theme="light"]` in `globals.css`), so every token keeps its job. Write tints as `ink/…` (`border-ink/10`, `hover:bg-ink/5`), never `white/…`, so they work in both. In light theme the logo switches to its navy-lettering artwork (§2), no chip, and the moving backdrop is hidden (the grid stays). The Oxford palette is a dark-theme choice only.

## 1. Voice

- Plain and short. Say what the thing is: "Book a session", not "Start your journey".
- No secondary lines, anywhere: no taglines, eyebrows, helper text or "this means…" notes under a field, heading or button. A field gets its label and nothing else (e.g. "Pick your exam day" + date + Save; never "Your portal stays open until…"). Rules the student doesn't act on stay out of the UI.
- **One exception: calculator errors (Dec 2026).** An error shows its code as the device does ("Error 5") plus one short line under the display saying why and what to do. It clears with CE|C.
- **Calculator gold (Dec 2026).** On the calculator only, gold also marks the 2ND key, the second-function labels above the keys (printed yellow on the real device; labels this calculator doesn't offer stay grey), and the value on screen in the values row under the display.
- **Calculator light (Dec 2026).** The calculator has its own Light/Dark button. Light gives the calculator box alone the portal's light palette (`[data-calc][data-theme="light"]` in globals.css); the page around it stays dark. The choice stays on the device.
- Numbers over adjectives: "Exam in 29 days · 1 of 5 topics done".
- Exam brands are always written with ® on first use (CFA®, FRM®) and never as if we are them.

## 2. Logo

- Use the exact lockup only: `frontend/public/brand/fip-logo.png` (white lettering) on dark surfaces, `fip-logo-dark.png` (the same pixels with the white made navy #0b1120, gold mark untouched) on light ones. `Logo.tsx` picks by theme. Never re-typeset, recolour any other way, stretch or add effects.
- Top-left in every bar, 30px high, linking to the website home.
- Keep clear space equal to the height of the "F" on all sides.

## 3. Colour: one job per colour

| Token | Hex | Job | Never |
|---|---|---|---|
| `canvas` | #0b1120 | Page background | |
| `surface` / `surface-raised` | #151e32 / #1c2740 | Cards, menus, raised buttons | |
| `line` | #24304a | Borders, dividers | |
| `ink` | #f8fafc | Body text, headings | |
| `muted` | #aab6c8 | Secondary text (still 4.5:1 on canvas) | Long paragraphs |
| `gold` | #d4af37 | **Money and commitment**: Book, Enrol, Pay, Accept; the active tab and page switch; exam day; overdue (dashed); counts that need action; a "Building" module in the study log; the study timer's break (the clock's last minute before it, blinking only without reduced motion and always with "Break in", and the break countdown) | Decoration, links |
| `quant` (white) | #f8fafc | **Go and do**: links (underlined), Join session, focus rings, sessions in the calendar. Same white as `ink`; the token keeps the job | Prices, warnings |
| red-300 | | Cancel, sign out, errors; a weak module in the study log (with gold = building, emerald = strong) | Anything reversible |
| `quant-bright` / `quant-soft` | #ffffff / #f8fafc | Top of the white button; text on light chips | |
| `google-green` (+ `-dark`, `-light`) | #1e8e3e | Opens Google Classroom (their brand, so students recognise it) | Anything else |
| `linkedin` (+ `-dark`) | #0a66c2 | Follow us on LinkedIn, share | Anything else |
| `whatsapp` (+ `-dark`) | #25d366 | WhatsApp chat and share | Anything else |
| `code` | #22272e | Code blocks | Anything else |

**Three colours, 60 / 30 / 10 (Dec 2026).** Navy is 60%: the page, cards and borders (`canvas`, `surface`, `surface-raised`, `line` are its shades). White is 30%: all text and the quiet and "go" buttons (`muted` is its grey shade). Gold is 10%: one primary button per screen, the active tab, exam day, counts that need action. Cyan is retired. Red and emerald are signals (error, correct), not brand colours; Google, LinkedIn and WhatsApp keep their own colours on their own buttons.

**One gold.** Gold is always #d4af37 at full strength: buttons, the selected page switch, badges, overdue topics. No second gold (no amber or yellow), and no faded gold for states: a disabled gold button turns neutral grey (`globals.css` does this for every gold button). `gold-bright` exists only as the hover state.

**Light theme values** (student portal, same jobs): canvas #e8ecf2, surface #f4f6f9, surface-raised #dde3ec, line #c3ccd9, ink #0b1120, muted #475569, gold #7a5d00 (hover #8f6d00), quant navy #0b1120 (top #1c2740). A soft grey-blue, not pure white, so cards and borders still separate. Gold goes darker and the go-and-do colour turns navy so they read on it; it's still one gold per theme. The state hues swap to their dark shades in light (emerald-200/300/400 → 800/700/600, red 200/300/400 → 800/700/600, violet and indigo 100/400 → 900/600), set once in `globals.css`, so a picked answer, "Sure", right/wrong and calendar dots stay readable on light; components keep writing the dark-theme shade.

**Oxford palette (student portal only, the student's choice).** In the Me menu a student can switch the portal to Oxford: canvas #0e1628, surface #162138, surface-raised #1e2b46, line #2a3754, ink #f6f3ee, muted #b0b7c6, and burgundy-rose #c45a74 (hover #d06f88) in gold's place, light enough for navy text on buttons and 4.5:1 as text on navy. Same jobs, same 60/30/10. It applies under `/student` only (`html[data-palette="oxford"]`, `PortalTheme.tsx`), is saved on the device, and never reaches the website, emails or admin. Light wins over it, so it shows in the Me menu only in dark.

Colour never carries meaning alone: overdue is dashed **and** gold, done is ticked **and** dimmed.

## 4. Type

| Role | Font | Use |
|---|---|---|
| Headings | Source Serif 4, semibold (italic allowed for a page's one display title) | Page and card titles ("Your study plan") |
| Body and UI | Source Sans 3 | Everything else, 16px base on phones |
| Figures | Source Sans 3 with tabular digits (`tabular-data`, `tabular-nums`) | Timers, money, scores, question numbers |

Scale: 12 / 14 / 16 / 20 / 24 / 30. Numbers that change (timers, money, scores) use tabular figures.

**Two families, one design (Dec 2026).** Source Serif 4 and Source Sans 3 were drawn as a pair, so titles and text always match. No monospace: the old mono labels were a big part of a generated, terminal look. `font-mono` still exists in class names but now maps to Source Sans 3; new code writes `font-sans` with `tabular-nums` for figures. Both load once in the root layout (`brand.test.ts` fails on any other, or on a third).

- **Reading text is Source Sans 3, always**: mock questions, answer options, explanations, body copy.
- **Labels are sentence case**: "Next session", not "NEXT SESSION"; no wide-tracked capitals above headings.
- **Serif only for titles**: one per card or page, never inside a question.
- Weight carries hierarchy, not new fonts: 400 body, 600 labels/buttons, 700 only for numbers that matter (score, timer).

## 5. Buttons: one primary action per screen

Shared classes: `frontend/src/core/components/ui/buttonStyles.ts` and `frontend/src/domains/students/components/buttons.ts`.

| Kind | Look | When |
|---|---|---|
| Primary | Raised gold (`RAISED_GOLD`, `BOOK_BUTTON`) | The one money or commitment action on the screen |
| Do now | Raised solid white (`RAISED_QUANT`, `JOIN_BUTTON`) | Join a live session, start a mock |
| Secondary | Dark with a light outline (`RAISED_PLAIN`, `BUTTON`) | Open, view, change |
| Quiet | Text only, muted | Cancel, Not now, Keep it |
| Destructive | Text, red on hover, behind a confirm | Cancel a session, sign out |

Keep the raised bevel, the glow and the tilt: they are part of the brand. No arrows inside buttons.

## 6. Icons

- **One set: Lucide** (24px, 1.5–2px round stroke, outline). It's what Notion, Linear, Vercel and shadcn use, so the shapes are already familiar.
- No emoji as icons in UI (the brand test checks).
- An icon always sits next to a label, except the avatar, close and slider arrow (‹ ›) buttons and the footer's LinkedIn and Instagram logos (`SocialIcons`), which carry an `aria-label`.
- Same meaning, same icon, everywhere:

| Meaning | Icon |
|---|---|
| Home | house |
| Sessions, Zoom, live class | video camera |
| Study plan, dates, deadlines | calendar |
| Mocks, tests, practice | clipboard with a tick |
| Classroom, course, programme | graduation cap |
| Progress, marks | line chart |
| Mistakes notebook | notebook |
| Syllabus, LOS (Plan's second page) | list tree |
| Ask in session (an LOS for the next 1-on-1) | message circle with a question mark |
| Start a study session (timer, syllabus reading) | play |
| Start EOC questions on a syllabus reading | list checks |
| Tutor's class notes on a syllabus reading | file text |
| Download a file you take away (syllabus CSV) | download |
| Hours & payments, invoices | receipt |
| Location, in person | map pin |
| Materials, files | file |
| Settings | gear |
| Sign out | log-out arrow |

## 7. Layout and placement (the same on every page)

- **Bar**: one sticky bar, 64px. Logo left, main navigation centre on wide screens, account right ("Me" menu: name, account pages, sign out). No second bar under it.
- **Phones and tablets (< 1024px)**: main navigation becomes a bottom tab bar, at most 5 items, icon over label, the active one gold. Content leaves room for it.
- **Tab labels** (bar and bottom bar): one short word under a 22px icon (Home, Sessions, Plan, Notes, Mocks; Class sits under Sessions so phones keep five), Source Sans 3, 11px, so they sit quiet like Instagram's icons but a new student still knows what each one is.
- **A tab with several pages** (Sessions: Book a session, My sessions; Mocks: Mock exams, Progress, Mistakes notebook, Topic drill) opens a small menu in the bar on wide screens. From tablets up (768px, md) the page also shows a pill switch at the top, every page visible at once.
- **Phones (< 768px) never get a pill switch or any sideways-scrolling row of tabs.** The tab opens on its first page; under that page's content, a "More in …" list shows the tab's other pages as rows (Lucide icon, name, one-line hint, chevron), close to the thumb. Every other page starts with one "‹ Sessions" / "‹ Mocks" link back; tapping the tab in the bottom bar does the same. Pattern from Duolingo's Practice hub and Apple's guidance (no overflow tabs, no hidden pages).
- **Nothing on a phone scrolls sideways.** Long labels wrap or get shorter ("Resume retake", not "Resume mistakes retake"); the portal's page column is clamped to the screen.
- **Two-column pages**: the main working area left, the narrow side panel (live preview, latest posts) right, about 22–24rem (Study plan, Book a session, Classroom). On phones they stack. When the side panel is reference rather than work (Study plan's progress details, programmes and materials; Classroom's latest posts), it folds into a slim rail from tablets up (768px, `SidePanel`): closed by default, one tap opens it, so iPads give the room to the main area.
- **The calculator panel folds and resizes (Dec 2026).** The financial calculator in mocks is the one panel a student can also drag wider or narrower (320–520px; from 1280px it never leaves the question under 560px). It opens from the Calculator button in the mock bar, resizes by its left edge or the keyboard (← →, Home, End; Enter folds; double-click resets) and keeps its width on the device (`CalculatorDock`). From 1280px it is a column that pushes the question; 768–1279px a card over the page; phones a sheet along the bottom. The keypad copies the exam calculator's key positions on purpose, like the Google review card: key names and the small second-function labels stay as printed on the device.
- **Rows, not tiles** (everywhere): lists of things (to-dos, mocks, contact ways, services) are rows in one panel split by hairlines; each row is icon, title, one detail, and opens its page. Figures get one headline number with the rest on a quiet line beside it, not equal stat boxes. Features alternate screen and text; steps sit on a timeline. Cards stay only for things you pick or buy (courses, packages, templates, questions). Portal Home: a greeting, one card for the next session, To do, At a glance.
- **Badges**: a small gold count on a tab only when something needs the student (overdue topics, sessions awaiting confirmation).
- **Every tab has a URL** (`?tab=…`), so refresh, Back and shared links land in the same place.
- **Width and rhythm**: `page-container` for everything, so the bar, cards and logo share one left edge. Spacing on a 4/8px scale; cards 24px padding (32px on desktop), 24px between cards.
- **Cards**: `rounded-3xl`, `border-white/10`, `bg-canvas/70` with blur; menus and popovers `rounded-2xl`, `bg-surface`.
- **Buttons are pressed, never selected**: no button (or link drawn as a button) lets its text be selected; a tap, double-tap or long press only presses it. Set once in `globals.css`; don't override it.
- **Website navbar**: the link pill shows from 1280px (xl); tablets and phones get the menu button. The Student portal button shows in full from 640px (sm), iPads included, and is never cut off at the edge.
- **Marketing pages** keep the website navbar and footer; the student portal, mock screens and admin never show them.

## 8. Motion

- 150–200ms for hover and press, 300ms for panels. Ease out on entry.
- No decoration that carries no information: no glow blobs, pulsing or pinging dots, gradient washes, scrambling titles or animated backgrounds behind text pages. The home hero shows the real mock exam screen, not a 3D scene.
- The home hero is a slider of five portal screens (Mock exam with scratchpad, Study plan, Progress, Mistakes, Booking): ‹ › arrows, dots, swipe on phones, never on a timer (`HeroShowcase`).
- Three light touches, all CSS (no animation library): a faint white spotlight under the cursor on cards you pick or buy (`SpotlightCard`), one gold light circling the hero's Book button only (`.star-border`), and figures that count up once: scores on the mock results (`CountUp`, CSS) and the headline figures on Hours & payments (`CountUpText`, when the tab opens). Nothing moves inside a mock exam.
- Everything respects `prefers-reduced-motion`.

## 9. Accessibility (non-negotiable)

- Text contrast 4.5:1, icons and borders 3:1.
- Visible white focus ring on every control; keyboard reaches everything; drag always has a button alternative.
- Touch targets 44px on phones (24px minimum on desktop).
- Live changes (saved, booked, moved) are announced with `role="status"`.

## 10. Rolling it out

1. Portal: one bar, bottom tab bar, dropdowns, Me menu. **Done (Nov 2026).**
2. `lucide-react` across the portal, website and admin; the brand test fails on emoji used as icons. **Done (Nov 2026).** Kept on purpose: brand logos (Google, LinkedIn, WhatsApp), charts, and the animated answer tick.
3. Website header and footer: same placement rules (logo left, nav centre, one gold action right).
4. Admin: same tokens, buttons and icons; its sidebar stays (admins aren't students).
5. Emails and WhatsApp templates: logo, gold for the one action, the same words as the buttons on the site.

Any screen that breaks a rule here is a bug: fix the screen, or change this guide on purpose.
