- The read-only Admin Assistant now receives explainable decision signals for lead priority, payment-evidence risk, compliance urgency, and Zambia/Lusaka Market Brief relevance; each score includes reasons and confidence and cannot mutate records.
- Admin can now grade Assistant answers as Correct or Needs correction, with an optional expected-answer note stored as an evaluation-only log event; this feedback does not change operational records or enable Assistant writes.
- Admin → Campaign Sandbox now creates a mobile-friendly, shareable draft preview from campaign copy and opaque product references; `CAMPAIGN_PREVIEW_SECRET` is required for new links, while legacy SKU links remain readable for compatibility. It is playtest-only and cannot publish, message customers, or mutate live stock.
- Campaign Sandbox now supports per-shot draft storyboards with editable caption, camera movement, and duration fields; shareable previews use opaque product references and remain draft-only with no publishing, messaging, or stock mutation.
- Campaign draft previews now include a mobile visual shot playtest with product imagery and previous/next controls; it remains planning-only and cannot publish, message customers, or change operational records.
- Admin Assistant now has optional browser voice controls for dictating questions and reading visible answers aloud; no app-side audio is stored, and the Assistant remains read-only with human approval required for any operational action.
- Campaign visual playtests can now download a versioned provider-neutral JSON shot manifest with opaque product references; it is draft-only and does not call a renderer, publish, message customers, or mutate operations.
- Campaign Sandbox now shows the API error and clears any previous preview when link generation fails, so missing `CAMPAIGN_PREVIEW_SECRET` is visible to the Admin instead of appearing successful.
- Campaign preview query parameters now type the optional `version` field used to distinguish new opaque links from legacy SKU links.
- Admin Leads now expose a consent-aware, read-only timeline of prior interest taps and follow-up statuses; daily digests include recent style/size follow-up updates without customer contact details.
- Admin Assistant now includes a source-grounded Operations Knowledge Map covering WhatsApp-only ordering, physical-book authority, sale evidence gates, lead follow-up, compliance preparation, and directional Market Brief research; it supplies policy context but cannot write, contact customers, approve sales, or bypass gates.
- The repository now includes an `npm test` policy contract using Node's built-in test runner; it documents and checks interest-versus-sale semantics, evidence gates, historical backfill preservation, consent markers, and knowledge-map source/guardrail fields.
- Admin → Analytics now exports a privacy-limited, schema-versioned JSON snapshot suitable for later BigQuery ingestion; it aggregates operational metrics and demand signals, excludes customer contacts, and cannot mutate source records.
- The analytics path now includes a read-only `scripts/analytics_mirror.py` importer for DuckDB; Google Sheets and physical records remain authoritative, while the DuckDB file is a rebuildable aggregate mirror with an explicit privacy contract.
- The DuckDB analytics importer now accepts empty size/channel breakdowns, binds the correct 14 snapshot values, and uses idempotent snapshot replacement for safe repeated imports; it never writes back to Google Sheets.
- An optional `scripts/analytics_postgres.py` importer now loads the same privacy-limited snapshots into transactional PostgreSQL tables, allowing PostgreSQL WAL-backed recovery for the analytical mirror without replacing Google Sheets as the operational datasource.
- Admin Analytics now includes a seven-day read-only review card with sales, WhatsApp taps, restocks, follow-ups, revenue, top style/channel, and human review prompts; the weekly Apps Script digest includes the same summary after a new version deployment.
- The digest test email now includes a seven-day analytics delivery check; scheduled weekly emails retain the full netted review and remain read-only.
- The automated Market Brief collector now includes permitted public Instagram and Facebook web-search results through Monid’s free TinyFish endpoint, restricted by domain and stored as New with source links.
- Market Brief now provides a 30-day Zambia market insight summary in Admin → Digest and all digest email types, aggregating channels, topics, local signals, and source-linked highlights while clearly labeling the output as directional research.
- Market Brief automation uses Monid’s public free Reddit, YouTube, and TikTok endpoints through an Apps Script trigger. It stores source-linked results as New, deduplicates URLs, respects the provider’s public-data/rate-limit model, and requires human approval before content planning or publishing.
- Admin → Digest now includes a source-linked Market Brief for public Reddit, YouTube, TikTok, and other research. Findings have new/approved/archived states; recent new and approved findings appear in digest emails, while content publishing remains human-approved.
- Recurring compliance calendar entries now generate the next monthly, quarterly, or annual open instance automatically when the current instance is marked Filed; overdue gaps are also generated safely without duplicating existing obligation/date pairs.
### 2026-12-08 — Compliance calendar and digest reminders

- Admin → Digest now includes a compliance calendar for accountant-confirmed obligations such as NAPSA, PAYE, ZRA, NHIMA, PACRA, levies, permits, and Workers’ Compensation. Entries track authority, frequency, due date, applicability, owner, status, notes, and evidence URL.
- Daily, weekly, monthly, and test digest emails include open calendar entries that are overdue or due within the next 30 days. Filed and not-applicable entries are excluded.
- Calendar entries are a preparation/reminder layer only: official portals, physical records, accountant review, and payment/filing confirmations remain authoritative. No return submission or tax calculation was automated.
- The Apps Script writer creates `COMPLIANCE_CALENDAR`, validates obligation/date/status fields, and requires a new deployment after this change.
### 2026-12-08 — Outcome-based operations workflow

- Admin Leads now supports follow-up statuses (`open`, `contacted`, `waiting`, `converted`, `closed`) stored as append-only `lead_followup` events; sending a follow-up automatically records `contacted`. Human confirmation remains required before recording a sale.
- Public helper questions are logged as privacy-minimized `question` events with topic and answered/unanswered signals. Admin Dashboard now reports unanswered questions and payment-question demand so repeated questions can become FAQ or human-support work.
- Dashboard outcome KPIs now include interest-to-sale conversion, open follow-ups, unanswered customer questions, payment questions, and unmet-demand taps for unavailable sizes. The read-only Assistant can answer lead, conversion, question, and payment-demand queries.
- Apps Script must be redeployed as a new version after the writer event allowlist change; no smart-invoice, automatic payment, or automatic sale mutation was added.
# PetalStepsTM — Project Memory

Living record of what has been built and how the pieces fit together. **Update this file in every PR that ships or changes behavior** — newest entries at the top of the changelog.

## Architecture at a glance

- **Storefront** — Next.js 15 + Tailwind v4 + shadcn UI on Vercel (`petal-steps-tm.vercel.app`). WhatsApp-only ordering to +260 760 732 751; prices in ZMW (unsigned integers); EU sizes 35–45; categories `matte | glossy | statement | red-bottom`.
- **Inventory database** — a Google Sheet. Reads via the published CSV (`PRODUCTS_SHEET_CSV_URL`); writes via the bound Apps Script web app (`scripts/stock_writer.gs` → `STOCK_WRITER_URL` + `STOCK_WRITER_TOKEN`). Writes land in the sheet instantly; the storefront's published CSV lags ~1 minute.
- **Sheet tabs** — `PRODUCTS` (MODEL/SIZE/COUNT + override cols NAME/PRICE/COLOUR/CATEGORY/PHOTO/DESC), `LOG` (interest taps + sold/restock events), `RECEIPTS` (key-guarded rows), `SUBSCRIBERS` (TS/EMAIL, case-insensitive dedupe).
- **Admin** — `/admin` behind `ADMIN_PASSCODE` → session cookie. Tabs: stock, reports, receipts, add style, mailing list.
- **Ordering truth** — "interest" = a client tapping *Send order on WhatsApp* (may never send); "sold" = the admin `−` tap (the trustworthy signal). Reports keep them separate.
- **Apps Script deploy** — every `.gs` change needs Deploy → Manage deployments → ✎ → **New version**; the `/exec` URL is stable across versions. POST responses 302 to an echo URL that must be fetched with GET.

## Changelog

### 2026-11-16 — Preserve decimal TaxOnline amounts

- Filing-period storage now preserves decimal TaxOnline amounts such as K123.45 instead of stripping the decimal and recording K12,345.

### 2026-11-14 — Compliance & Filing foundation

- Added the admin **Compliance** tab and `/api/admin/compliance` route.
- Apps Script now creates and manages `RECEIPT_REGISTER`, `RECEIPT_EXCEPTIONS`, `FILING_PERIODS`, and `FILING_EVIDENCE` tabs.
- Physical or digital receipts can be registered with permanent statuses (`valid`, `unused`, `void`, `reissued`, `needs_review`); receipt exceptions and filing-period review/approval records are append-only and auditable.
- The monthly view detects registered sequence gaps, calculates a clearly labelled planning figure using the K2,500-above method, and warns that TaxOnline/accountant confirmation remains required.
- Existing digital receipts can be synchronized into the compliance register; verified exceptions can be resolved with an explanation; the period view exports a receipt ledger CSV and printable filing memo.

### 2026-11-10 — Separate sold from removed stock ([PR #53](https://github.com/OrisonWorks/PetalStepsTM/pull/53))

- Stock admin now has distinct actions: **Mark sold** decrements inventory and contributes to sales/revenue; **Remove** decrements inventory without creating a sale. Both actions can be undone, and the Activity tab labels removals separately.
- Removal and undo notes carry a small `· remove` marker so the writer and reports can pair them correctly without changing the existing LOG columns.

### 2026-11-09 — Add explicit Drive authorization helper ([PR #52](https://github.com/OrisonWorks/PetalStepsTM/pull/52))

- `scripts/stock_writer.gs` now exposes `authorizeDrive()` for the Apps Script editor. Running it once grants the Drive scope and creates/reuses `petalsteps-photos`, avoiding the confusing first-upload `DriveApp` permission error.
- README stock-admin setup now includes the one-time authorization and redeploy step.

### 2026-11-09 — Grand-opening banner removed ([PR #51](https://github.com/OrisonWorks/PetalStepsTM/pull/51))

- The `SaleBanner` gradient section ("Grand opening · 24 October 2026 · Come celebrate with us in Thompson Park") is deleted — the event passed. The shop's almost-gone filter stays reachable via the filter chips and `?cat=low` deep link.

### 2026-11-10 — Persistent correction for mistaken sale logs ([PR #54](https://github.com/OrisonWorks/PetalStepsTM/pull/54))

- Activity now exposes a persistent **Not sold** action for recorded sale rows. It appends an auditable `void` LOG entry matched by model, size, timestamp, and original note; current stock is unchanged.
- Reports, revenue, leads, and digest rollups pair `void sold ...` with the original sale, removing the mistaken sale from business totals. The writer rejects duplicate corrections.

### 2026-11-12 — Timestamped and legacy sale correction compatibility ([PRs #56](https://github.com/OrisonWorks/PetalStepsTM/pull/56), [#57](https://github.com/OrisonWorks/PetalStepsTM/pull/57), [#58](https://github.com/OrisonWorks/PetalStepsTM/pull/58), [#59](https://github.com/OrisonWorks/PetalStepsTM/pull/59))

- **Restore sale** appends an auditable `unvoid` event without changing current stock; exact restorations pair by model, size, original sale timestamp, and note.
- Timestamp-aware parsing distinguishes duplicate sale notes, while legacy `void` and `unvoid` rows without ISO timestamps remain supported for reports and Apps Script rollups.

### 2026-10-30 — Reports v2: week/month rollups + digest emails (PR #49)

- `/api/admin/report` takes `period=day|week|month`; week = the ISO Mon–Sun containing `day`, month = its calendar month. Period ranges pull `n=5000` and filter locally.
- Reports tab renamed "Sales report": Day/Week/Month toggle, a fourth "est. revenue" KPI card (net sold × `salePrice`), and a per-model Revenue column (in the CSV export too).
- Writer gains `weeklyDigest()` (Sunday ~20:00, last 7 days) and `monthlyDigest()` (1st ~08:00, previous calendar month) — sold per model with `· K` stamp revenue, undo count, receipts total, taps. Both registered by `installTriggers()` — rerun it after deploying the new writer version.
- Dead-stock + low-stock alert cards already live on the dashboard (PR #29 era) — not re-added here.

### 2026-10-30 — Lookbook, size guide, social links (PR #47)

- New `Lookbook` section between Why Us and FAQs: 6-shot editorial grid (flatlay + category photos) with a lightbox dialog; header nav gains a "Lookbook" link.
- New `SizeGuide` component: EU 35–45 → UK/US/foot-cm conversion dialog, triggered from the shop "My size" strip and the footer Help column.
- `IG_URL`/`TIKTOK_URL` constants in `src/lib/utils.ts` (empty until handles exist); the footer renders Instagram/TikTok links only when set.

### 2026-10-30 — Admin hide/publish styles (PR #48)

- The sheet `ACTIVE` column already hid a style from the storefront but admin could never see it — the parser dropped hidden rows even for `?all=1`. Now `getProducts(includeEmpty=true)` returns them with `hidden: true` on `Product`; the public path is unchanged.
- Stock tab: a **Hidden (n)** filter chip, a "Hidden from shop" badge on hidden cards, and a Hide/Publish button per style — POSTs `active: "hidden" | "TRUE"` through the existing `/api/admin/product` → writer `updateProduct` path (writes on the model's first row, which `firstInGroup` reads).

### 2026-10-30 — WhatsApp Cloud API plumbing, env-gated (PR #50)

- `src/lib/whatsapp.ts`: `waCloudConfigured()`, `waSendText`, `waSendTemplate` over Meta Graph v21.0 — all no-op until `WHATSAPP_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` exist.
- `/api/admin/send-update` (POST, authed): sends via Cloud API when configured; on any failure or missing config returns `{mode:"link", link}` so the caller opens wa.me — one button covers both worlds.
- `/api/whatsapp/webhook`: GET verifies Meta's handshake via `WHATSAPP_VERIFY_TOKEN`; POST logs inbound customer texts as `whatsapp` LOG events (new whitelisted event in `logEvent`) → visible in Activity under Admin actions.
- Leads tab contact cells now call send-update instead of a raw wa.me href — identical UX until Meta is wired, then it sends in-app.
- Env vars documented in `.env.example` + README; free-form text only delivers inside Meta's 24h window, templates beyond it.

### 2026-10-30 — Remove duplicated policy cards (PR #46)

- The three printed policy cards (order & payment, Lusaka delivery, out-of-town delivery) rendered twice on the storefront — under FAQs (their contextual home, with "tap the policy cards" copy) and again inside the Contact section. Dropped the Contact copy.

### 2026-10-30 — Photo upload in admin (PR #45)

- **Upload product photos** — Add Style and Edit forms get an "Upload image" button beside the photo URL field: file → base64 → `/api/admin/upload-photo` → writer `uploadPhoto` action → a shared `petalsteps-photos` Drive folder (anyone-with-link) → the returned `lh3.googleusercontent.com/d/<id>` URL fills the field. Live thumbnail preview; 3 MB cap (Vercel payload limit); png/jpeg/webp/gif/avif. Save buttons lock while an upload runs. `next/image` remotePatterns extended to lh3.
- **Deploy note** — the `uploadPhoto` action needs a stock_writer.gs New-version deploy; uploads fail with "writer error" until then.

### 2026-10-30 — Review fixes: sale-time prices, server-side audit (PR #44)

- **Writer stamps sale price** — sold/restock/undo LOG notes now carry `"a→b · K450"` (price scanned across all of the model's rows, first nonempty). Revenue uses the stamped price so history survives price edits and fallback-catalogue reads; legacy rows without the suffix fall back to list price. Undo pairing compares only the first note segment. **Needs a stock_writer.gs New-version deploy.**
- **Audit moved server-side** — `/api/admin/audit` route deleted (an authed caller could forge events); `src/lib/audit.ts` `auditWrite()` runs inside the action routes via `next/server after()` — never blocks the response. Events: edit, create (+bulk), receipt, unsubscribe.
- Dashboard revenue KPI now shows "—" when the log read failed instead of K0.

### 2026-10-30 — Activity audit tab + revenue fix (PR #43)main

- **New `activity` tab** — renders the LOG sheet newest-first (sales, restocks, undos, order taps + admin writes) with action chips, filter groups (all / stock / taps / admin), pager and CSV export.
- **Audit writes** — `/api/admin/audit` (cookie-authed) forwards `{event, model, note}` to the writer's `logEvent`; whitelist extended to `edit`, `create`, `receipt`, `unsubscribe` (newsletter already self-logs). Client calls it fire-and-forget after product edits, new style + bulk import, receipt create, subscriber opt-out. **Needs a stock_writer.gs New-version deploy for the new event rows to land.**
- **Revenue fix** — dashboard KPI + analytics trend/CSV revenue now = net pairs sold × list price (was receipts-only, so it read K0 when sales weren't receipted). Labelled "Est. revenue". Receipts still feed payment mix + paid-receipt count only.

### 2026-10-30 — Admin tables scroll on phones (PR #42)

- All six admin tables (subscribers, daily report, bulk-import preview, top models, repeat customers, leads) wrapped in `overflow-x-auto` with a `min-w-*` so columns stay readable on narrow screens instead of squishing. Stock rows already used flex-wrap and need nothing.

### 2026-10-30 — Style names + colours in admin reports (PR #41)

- Reports tab daily table, its CSV (`model,name,colour,sold,…`) and the PDF now show `Name · Colour` with the SKU code kept as a subtext/second column.
- Analytics: Top models table + CSV and the Sell-through bars label styles as `Name · Colour` too (Leads already showed names).

### 2026-10-30 — Lottie animations (PR #40)

- **`src/components/Lottie.tsx`** — dotLottie wrapper (`@lottiefiles/dotlottie-react`, files in `public/lottie/`) that renders nothing under `prefers-reduced-motion`, keeping the photosensitivity rule intact.
- **Order sent** — checkout submit now shows an in-drawer checkmark animation + "Order ready — opening WhatsApp…" (~1.6s) before wa.me opens, replacing the plain toast.
- **Empty bag** — animated empty-bag illustration in the cart drawer empty state.
- **Hero** — slow falling-petals accent behind the hero content (50% opacity, pointer-events-none, aria-hidden).

### 2026-10-30 — Storefront search fixes (PR #38)

- Search now normalizes both query and catalogue text (case + punctuation folded): "red bottom" matches "Red-Bottom", "nude-pink" = "nude pink". Match text widened from name+colour to name+colour+category+description, so "matte", "slingback", "kitten heel" all work.
- Typing in the header search scrolls to `#shop` on the first keystroke so results are visible instead of changing off-screen below the hero.

### 2026-10-30 — Lead contacts + consent banner (PR #39)

- **Consent banner** (`src/components/ConsentBanner.tsx`) — one-time banner until Accept/Decline, stored in localStorage `ps-consent`. Covers saving checkout name/number for order follow-up (the site has no tracking cookies); "No thanks" keeps taps anonymous and ordering still works.
- **Contact in interest taps** — when consent is given, CartDrawer sends `consent:true` + a structured `contact` field; the server strips any client-written `· for/· tel` from the note and rebuilds the segment itself (appended after `· in AREA`, phone normalized to E.164 via `waNumber`). `kind=leads` returns `who`/`phone` from the newest open tap (first-tap rows included); the admin Leads table shows the contact as a wa.me follow-up link with a stock-aware pre-filled message ("in stock" vs "out of stock — let you know when it's back"), and leads CSV gains name/phone columns. `/api/log-interest` note cap raised to 300 chars. stock_writer.gs needs a new-version redeploy for who/phone to reach admin.
- **Areas regex** — the Analytics `· in AREA` parser now stops at the next `·` instead of anchoring to end-of-note, so consented taps still count toward taps-by-area.

### 2026-10-30 — Accessibility & UX audit fixes (PRs #36, #37)

- **Storefront a11y** — product card image/name are real `<button>`s (keyboard + screen-reader accessible); qty −/+ buttons and chat/search inputs get `aria-label`s; checkout form gets labels, `type="tel"` and `autocomplete` on name/phone/location + labelled courier & referral selects; search placeholder no longer mentions hidden SKUs.
- **Admin a11y** — passcode field gets `aria-label` + `autocomplete="current-password"`; newsletter subject/message and report-date inputs labelled. (Edit/add-style forms already had wrapping labels.)
- **Global** — skip-to-content link + `theme-color` in the layout, `touch-action: manipulation` + transparent tap-highlight + balanced headings in globals; ConfirmDialog gains a Tab focus trap + body scroll lock; decorative stars/marquee duplicate marked `aria-hidden`; explicit `transition-*` properties; below-fold images lazy-load.
- **Deep-linkable shop** — `?cat=`, `?size=`, `?sort=`, `?q=` reflect the storefront filter/sort/size/search state — refresh-safe and shareable.

### 2026-10-29 — Report exports, table pagination, anti-blink accessibility (PR #35)

- **Reports tab exports** — `CSV / Excel` and `Export PDF` buttons on the daily report. PDF is built client-side with jsPDF + autotable (lazily imported): `logo-mark.png` header, "PetalSteps™ — Daily report", date, KPI line, per-model sold/taps table.
- **`src/components/Pager.tsx`** — shared `usePager(items, per)` hook + `<Pager>` prev/next/numbered control (hides on single page, clamps when lists shrink). Applied to every admin list: stock cards (10/pg), subscribers (15), daily report rows (15), leads (15), analytics top-models + repeat-customers (10), bulk-import preview (10). Top-models/repeaters now show all rows paged instead of hard-capped.
- **Storefront blinking removed** — the `animate-pulse` on every product card's image box (pulsed forever, not just while loading) and the promo loader are gone; `prefers-reduced-motion` also stops the marquee ticker and smooth-scroll for photosensitive viewers.

### 2026-10-29 — Confirm-before-write dialogs across /admin (PR #34)

- New shared `useConfirm` hook + branded modal (`src/components/ConfirmDialog.tsx`) gates every mutating admin action: sold/restock/undo per size, product Edit save, add style, bulk CSV import, receipt create, newsletter send (replacing `window.confirm`), subscriber opt-out, and logout. Cancel/Esc/backdrop aborts.
- Unsaved edit guard lives on `AdminPage`: `EditForm` reports dirtiness via `onDirty`; all unmount paths (Cancel, row Close, Edit-other, tab switch via `goView`) funnel through `closeEditor` which confirms once before discarding.

### 2026-10-29 — Demographics: checkout location into interest taps + Areas card (PR #33)

- Checkout `Location` now rides in the interest-log note (`qty N · via X · in Y`) so demand-by-area exists even before a sale. Analytics "Areas" card shows both paid sales (receipts, amber) and interest taps (checkout location, rose). Referral parsing hardened to segment-by-`·`.

### 2026-10-29 — Scrub stock counts + SKU from the client payload (commit 2a87ce3, direct to main — no PR)

- Public product data (`page.tsx` props and `/api/products` without `all=1`) is now `ClientProduct`: per-size `"in"|"low"` flags (≤3 = low) + `lowStock` (≤5 total), no `sku`, no counts — dev tools show nothing more than the UI does. Admin keeps full `Product` via `?all=1`.
- Ordering identifies styles by **name**: the WhatsApp message and cart drop the code; `/api/log-interest` resolves name→SKU server-side so sheet LOG/leads/analytics stay SKU-based. Cart keys migrate on load.
- Chatbot loses exact-SKU lookup (name/colour matching only); site search no longer matches SKU.

### 2026-10-29 — Hide the style SKU on the storefront (PR #32)

- Same privacy rule as stock counts: clients see name + photo, never the model code. Removed from product card footer ("In stock"), quick view ("ZMW"), and bag line items. SKU still rides inside the WhatsApp order message (the store needs it to identify the style), still matches chatbot queries and site search invisibly, and is fully visible in /admin.

### 2026-10-29 — Admin filters + WhatsApp bubble bottom-left (PR #31)

- **Dashboard range filter** — Today / 7 days / 30 days chips re-scope the sold, order-taps and revenue KPIs (stock KPI stays live).
- **Stock tab filters** — chips: All / Low stock / Sold out / per-category (Matte, Glossy, Statement, Red Bottom).
- **Leads filters** — All / In stock / Needs restock; the open-leads count and CSV export follow the filter.
- **WhatsApp FAB moved to bottom-left** (real WhatsApp glyph, `bottom-20 left-4`, `md:bottom-8 md:left-5`) — mirrors the chatbot bubble on the bottom-right; MobileOrderBar still sits at bottom-3 on mobile.

### 2026-10-29 — Hide exact stock counts on the storefront (PR #30)

- Client-side never shows exact pair counts for privacy: card badge reads "Only a few left" (≤5), card footer "In stock · SKU", shop header drops the pair total, hero swaps "Pairs available" for a "WhatsApp ordering" stat, quick-view size cells show "in stock"/"few left" (≤3), chatbot says "in stock"/"only a few left" instead of quoting numbers, promo video ("12 pairs"/"247 pairs") and the mauve-heel description ("Only 3 pairs") reworded the same way. Exact counts remain in the JSON payload (needed for in-stock detection) and fully visible in /admin.

### 2026-10-29 — Analytics: revenue trend, funnel, sell-through (PR #29)

- **Revenue trend** — daily receipt totals now draw a third (emerald, own-scale) bar in the sales-trend card with a K-total in the header and a "revenue K" column in the CSV export.
- **Demand funnel** — order taps → sales logged with conversion %; receipts sit beside it as an independent count + K total (they aren't linked to stock sales — one receipt can cover several pairs), so they are NOT a conversion stage. Taps−sold is not labeled unserved demand — true open demand lives in the leads tab.
- **Sell-through** — per-style sold ÷ (sold + stock on hand) %, top 12; only computed against LIVE sheet stock (`stockLive` prop — hidden when the catalogue is on fallback, which lacks sheet-only styles and would fake 100% sell-outs), and SKUs absent from the stock map are skipped rather than read as zero.

### 2026-10-29 — Storefront chat widget (PR #28)

- **ChatWidget** — floating helper bubble (above the mobile order bar; BackToTop shifted up on mobile to clear it). Rule-based replies cover: live stock/size/price lookups (fuzzy product match + EU size extraction), ordering steps, payment numbers, Lusaka Yango collection, couriers, 5-day hold, hours, location, WhatsApp, returns, greetings. Unmatched → WhatsApp deep link. Quick-reply chips seed the conversation. This is the pattern that later plugs into WhatsApp Cloud API.
- Matcher details: exact SKU detected against the raw query (punctuated SKUs like `18085-33`/`9511-6/C` survive); scoring covers name + colour words ("Apricot" resolves via `color`); tied matches ask "which one?" instead of guessing; a size carries over as `pendingSize` so the clarify→answer turn still answers the original lookup.

### 2026-10-29 — Newsletter, leads, one-click triggers (PR #27)

- **Newsletter** — new `newsletter` admin tab: subject + message, pick up to 4 in-stock styles to feature, branded HTML template (logo, product cards, shop CTA) with live iframe preview. Sends to every SUBSCRIBERS row via writer `sendNewsletter` (MailApp); Gmail's ~100/day quota caps the batch and the UI reports sent/failed/remaining.
- **Leads** — new `leads` tab: order taps (interest log rows) with no later sale of the same model+size, via `kind=leads`. Table flags "in stock — follow up" vs "sold out — restock", CSV export.
- **installTriggers()** — run once in the Apps Script editor to create `dailyDigest` (daily ~21:00) + `backupSheet` (Sundays ~06:00); idempotent, replaces existing triggers.
- New routes: `POST /api/admin/newsletter`, `GET /api/admin/leads`, `POST /api/admin/unsubscribe` (all admin-gated).
- **Opt-outs** — SUBSCRIBERS gains STATUS/LAST_BATCH columns: "stop" rows are skipped by every send and shown "opted out" in the mailing-list tab (per-row stop button honors reply-STOP; resubscribing clears it). LAST_BATCH stamps a hash of the full subject+text+html per sent address, so quota-interrupted sends resume where they stopped yet a reused subject still reaches everyone; the preview iframe is sandboxed and photo URLs are attribute-escaped (absolute photo URLs supported).
- `kind=leads` pairs undo↔original log rows (same pairing as the admin UI) so an undone sale stops hiding the taps it once filled.


### 2026-10-29 — Review fixes for PR #25 (PR #26)

- AnalyticsPanel now nets the FULL log before cutting to the selected range — an undo inside the range pairs with its original outside it (both drop) instead of reading as a negative sale; dashboard and analytics totals agree.
- `netLogRows` computed once per render and shared across the trend/top-model/size-demand/referral summaries (was 3 separate O(n²) passes).

### 2026-10-29 — Review fixes for PR #24 (PR #25)

- `netLogRows()` pairs each `undo` with the original write it reversed (same model+size, mirror-image `a→b` note) and drops BOTH — the sale is removed from the day it actually happened rather than netted off the undo's day. Unpaired undos keep the -1 fallback.
- Undo writes no longer offer an "Undo" toast action (undo-of-undo can't be expressed in the log).
- `logOk` now requires `logSupported === true` — a failed analytics fetch shows `—` KPIs, not zeros.

### 2026-10-29 — Review fixes for PR #23 (PR #24)

- `countAction()` nets `undo` rows off the action they reversed (direction parsed from the `a→b` stock note: next>prev reversed a sale). Reports, dashboard KPIs, trend/top-model/size-demand charts all count net — an undone sale no longer counts as sold.
- KPI cards show `—` and the dead-stock card says "couldn't check" when the log read fails, instead of claiming zero sales.
- CSV export escape now also catches whitespace before `=+-@` (`" =cmd"` no longer executes as a formula).

### 2026-10-29 — Review fixes for PR #21 (PR #23)

- `kind=log` cap raised 1000→5000 (older sales kept); undo writes log as `undo` (excluded from sold/restock counts) instead of a fake sale/restock — the `undo:true` flag flows client → `/api/admin/sold` → writer.
- `/api/admin/analytics` returns `logSupported`/`subsSupported`/`receiptsSupported` flags; panels warn on failed reads instead of showing fake zeroes, and dead-stock hides when the log read failed.
- Repeat customers count across ALL receipts; only those with a purchase inside the range are listed (total shown = in-range spend).
- `downloadCsv` prefixes leading `=+-@` with `'` — exported names/fields can't execute as spreadsheet formulas.

### 2026-10-29 — Admin dashboard + analytics (PR #21)

- **Dashboard** (new default admin view): KPI cards — pairs in stock, sold today, order taps today, revenue today; low-stock alerts (≤5 pairs) and dead-stock list (never sold in the log); quick links.
- **Analytics tab**: 7/14/30-day ranges — daily sold-vs-taps trend, top models sold vs interest, EU-size demand heatmap, payment mix (K), referral-source split (from checkout "how did you hear" + receipt field), area split from receipts, subscriber growth, repeat customers by phone; CSV export on the main tables.
- New `GET /api/admin/analytics` — one call returning LOG + RECEIPTS + SUBSCRIBERS for client-side aggregation.
- **Undo sold/restock** — every ± toast gets an Undo action that posts the inverse write.
- **Receipt form**: client name autocomplete from past receipts (datalist), "repeat customer" badge on a phone that appears before, new **Area/city** and **How did they hear** fields → stored on the receipt row (AREA/HEARD headers auto-created).
- `stock_writer.gs`: `kind=receipts` doGet (all rows, keys stripped) + `area`/`heard` receipt fields. **Needs one more New-version redeploy** — panels warn when it's missing and log/subscriber analytics still work without it.

### 2026-10-29 — Storefront UX Phase 1 (PR #20)

- "My size" EU 35–45 filter chips in the shop — filters styles to those with stock in that size (AND-combines with category filter).
- Size strip on every product card: all 11 EU sizes, in-stock highlighted.
- Sticky mobile order bar (bag count + total → opens checkout) and a back-to-top button.
- Optional "How did you hear about us?" select in checkout → appended to the WhatsApp order message and the LOG interest note (referral-source analytics data).
- Reviews section moved above the catalogue for early social proof; shimmer placeholder behind product images.
- Quick-view modal already existed (photo, size pick, add-to-bag) — unchanged.

### 2026-10-29 — Brand logo on the site (PR #19)

- `public/brand/logo-mark.png` — transparent-background wordmark cut out of `logo.jpg` (the watercolor mark from the FAQ cards/receipts); `logo.jpg` square kept for badges/favicon.
- Header brand lockup (Flower2 + text) replaced by the logo mark; same mark used in the hero, admin login, and receipt header.
- Footer and admin header get the square logo as a rounded badge (black script wouldn't read on dark backgrounds).

### 2026-10-29 — FAQs, mailing list, error states (PRs #15–#17)

- FAQs section (`#faqs`, linked from footer) with transcribed policy answers: ordering, payment numbers, Yango bookings, couriers, 5-day hold.
- Policy-card images (order & payment, Lusaka delivery, out-of-town) open full-size on tap via a dialog.
- Newsletter form now really subscribes: writes to `SUBSCRIBERS` tab via the writer's `subscribe` action, deduped, honeypot + 60/hr global rate cap.
- Admin **mailing list** tab: subscriber count, newest-first list, copy-all-emails to clipboard.
- Failed subscriber loads show an error + Retry instead of a fake "0 subscribers" empty state.

### 2026-10-28 — Add style + bulk CSV import (PRs #10–#14)

- Admin **add style** tab: create a brand-new model (code, name, colour, price, category, photo, per-size starting stock) appended to `PRODUCTS` via `createProduct`; appears on the shop within ~1 min.
- **Bulk CSV import**: template download, browser-side validation preview (bad rows flagged/skipped), one confirm writes all valid rows in batches.
- Receipt writes hardened: every field under its own column header in one atomic row; safe on reordered/duplicate-header tabs.
- EU 35–45 sizes enforced; prices must be whole numbers (exploit for `450.50`→K45050 closed).

### 2026-10-28 — Reports, receipts, event log, email backups (PRs #8–#9, #11–#13)

- `LOG` tab: every WhatsApp-order tap logged (model, size, timestamp) plus admin sold/restock actions. Client phone numbers are intentionally NOT logged.
- Admin **reports** tab: per-day pairs sold per model, interest taps, restocks; `?day=YYYY-MM-DD` filtering.
- Admin **receipts** tab: numbered receipts (PS-0001…) matching the printed pad — auto number, quick-add items from live stock, amount-in-words, cash/cheque/momo/bank, balance. Each gets an unguessable public link `/receipt/PS-xxxx?key=…` for WhatsApp/email sharing. Interim until ZRA smart invoicing.
- Apps Script `dailyDigest` + `backupSheet` functions for time-driven triggers: evening sales summary email and daily/weekly CSV backup of every tab (Gmail auth prompt on first trigger run).
- Security hardening from Devin Review rounds: write locks, global login rate limit, formula-injection escaping, key-guarded receipts, honest logEvent failures (no double-sales).

### 2026-11-14 — Compliance submission handoff (PR #63)

- Compliance close now loads saved TaxOnline acknowledgement/payment references per selected month and preserves them when ordinary review or approval saves omit those fields.
- Recording a submitted period requires the actual TaxOnline tax amount; the planning estimate remains advisory and is not stored as the confirmed liability.
- The live Apps Script writer must be redeployed as a new version after this change.

### 2026-11-14 — Physical Book Mode

- Compliance now supports physical receipt photo evidence, optional Hugging Face OCR drafts, and daily cash/mobile-money/bank reconciliation.
- OCR is never authoritative: staff must verify every value against the physical book before registering a receipt.
- Daily reconciliation records the calculated valid-receipt total and marks unmatched payment totals as exceptions instead of changing receipts or stock.
- New stock sales now require a receipt number and stamp it into the sale log; removals remain receipt-free because they are not sales. Sales reports expose older sales missing receipt evidence.

### 2026-11-14 — Historical sale receipt backfill

- Compliance now supports append-only links from a legacy sale timestamp/model/size to a verified receipt number.
- Backfilling evidence does not change stock, revenue, or original LOG history; Sales Report missing-evidence counts honor these links.

### 2026-11-16 — Multi-recipient daily digest

- Scheduled digest emails now prefer the comma-separated `REPORT_EMAILS` Apps Script property, while preserving the legacy `REPORT_EMAIL` fallback.
- Admin now has a Digest tab to configure recipients, enable or disable the daily trigger, and send an explicitly confirmed test email without opening Apps Script.
- Digest trigger updates are serialized with a script lock so concurrent settings saves cannot create duplicate daily triggers.

### 2026-11-16 — Compliance writer deployment diagnostic

- The Compliance API now converts an outdated Apps Script `unknown kind` response into an actionable message instructing the administrator to deploy the latest `stock_writer.gs` as a new version.
- Compliance writes now follow the Apps Script web-app redirect and read its JSON echo response, so registering a receipt does not remain pending after the writer accepts the POST.
- CompliancePanel now renders its confirmation dialog; Register receipt and other confirmed actions no longer wait invisibly for an unrendered modal.
- The system-generated Receipts admin tab is hidden for the physical-book workflow; Compliance remains the supported receipt-recording interface while existing receipt data stays available to analytics and migration logic.
- Compliance receipt images are resized and JPEG-compressed in the browser before photo upload or OCR, keeping the base64 JSON request below Vercel's function payload limit instead of relying on the server route to reject oversized originals.
- Receipt registration now shows an in-form progress state and a persistent success confirmation; if evidence linking fails after the register write, the UI distinguishes the saved receipt from the evidence follow-up.
- New `sold` stock writes must now reference an existing `RECEIPT_REGISTER` row with `Valid sale` status; `remove` actions remain receipt-free and historical sales remain backfillable through Compliance.
- The agreed stricter rule requires a receipt photo as well: new `sold` writes must reference a `Valid sale` receipt with evidence stored in the register or filing-evidence record; photo evidence is not required for `remove` or historical backfill actions.
- Admin navigation now supports client-side search for stock styles, open leads, activity events, and historical sales awaiting receipt backfill; existing category/status/date filters remain available.
- The stock writer receipt-validation path uses the active spreadsheet variable; the live `ss is not defined` sale error was caused by a deployment containing the validation code before this variable fix.
- Compliance now supports replacing an attached receipt photo; the replacement updates the register and filing-evidence links while preserving the receipt record.
- Receipt-number validation treats numeric receipt values with or without leading zeros (for example, `040` and `40`) as the same physical receipt while preserving the entered display value.
- Petty Cash is an Admin module for audited expenses, top-ups, returns, adjustments, receipt photos, approval/payment states, and cash-count reconciliation; it supplements rather than replaces the physical cashbook.
- Daily, weekly, and monthly digest emails include petty-cash paid/reconciled totals and pending-entry totals for the configured recipients.
- Admin → Records is the unified searchable records hub; exports are available as CSV, Excel-compatible `.xls`, and PDF while source-of-truth records remain in the connected Google Sheet.
- Validation is enforced both in Next.js routes/forms and in the Apps Script writer: dates must be real and non-future, periods must be valid and match dates, money must be finite/non-negative, and receipt/evidence/status/size/product inputs are constrained before writes.
- Admin optimization keeps the distinctive top menu as the primary navigation, adds sticky horizontal scrolling and accessible active states, a `/` global search for styles/SKUs and section jumps, and a dashboard Action Centre for low stock, missing evidence, and data-read warnings.
- Admin → Assistant is a protected read-only operational assistant over current analytics, Compliance, and Petty Cash snapshots; it falls back to deterministic answers without an AI provider and cannot perform writes. Optional OpenAI-compatible configuration uses AI_API_KEY, AI_BASE_URL, and AI_MODEL.
- Records now offers saved operational views, a detail drawer for source/evidence context, safe bulk export selection, and mobile Admin quick actions for Stock, Petty Cash, and Assistant; existing validation, approval, and receipt-photo gates remain unchanged.
- Records bulk selection now uses stable record keys across filtering, and the Missing evidence view recognizes linked Compliance sale evidence; mobile Admin content has bottom spacing so the quick-action bar cannot cover stock pagination.
- Records now prefer the current Compliance register photo for linked sales, so replacing a receipt image is reflected after refresh instead of leaving a stale sale evidence link.
- Admin now includes a floating Ask bubble that opens the existing protected read-only Assistant from any section; it remains separate from the storefront and cannot perform writes.
- The storefront Lookbook now offers optional short browser speech narration for each caption, providing an ElevenLabs-inspired audio layer without requiring a provider key or changing WhatsApp-only ordering.
- Airtel Money customer payment references now use +260 77 047 1308 under Tumelo Mwaba across the payment guidance, chat assistant, and cart checkout copy.
- The storefront Order & Payment Details card artwork now also shows Airtel +260 77 0471308 and Tumelo Mwaba; the card remains editable as a managed image asset.

### 2026-10-27 — Sheet inventory + admin foundation (PRs #1–#7)

- Storefront reads live stock from the published stock-take CSV (`MODEL/SIZE/COUNT` rows), falling back to `src/lib/products.ts` when the sheet is unreachable.
- `/admin` passcode login (cookie session, rate-limited) with per-size stock `−`/`+` (markSold/restock) against the sheet.
- Product photo + colour shown on admin stock cards.
- **Edit** product details from admin — writes override columns (NAME/PRICE/COLOUR/CATEGORY/PHOTO/DESC) on the sheet row; clearing a field reverts to the stock-take value.

## Pending / known limitations

- **MTN Zambia reachability** — `*.vercel.app` is unreachable on MTN (works on Airtel); fix is a custom domain. Deferred by user.
- **Manual ops steps after writer changes** — paste latest `stock_writer.gs` → New version deploy; optional `dailyDigest`/`backupSheet` triggers; Vercel `STOCK_WRITER_URL` must track the live `/exec` URL.
- **Deferred**: ZRA smart-invoice integration, non-WhatsApp checkout, 4 hidden SKUs (3500-1, 9116-5, 9511-6, ZJ000628) — fixable via admin Edit.
