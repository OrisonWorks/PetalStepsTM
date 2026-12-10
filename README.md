# Petal Steps by Thandiwe Mwaba — Website

Women's heels storefront for Lusaka, Zambia. Next.js 15 + Tailwind + shadcn-style UI + Remotion promo. Orders go to WhatsApp **+260 760 732 751**. Prices in ZMW (K450–K650).

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
```

## Inventory: Google Sheet is the datasource

The shop reads its catalogue from a published Google Sheet. If the sheet is unreachable, it automatically falls back to the built-in catalogue in `src/lib/products.ts`, so the shop never goes blank.

### One-time setup

1. Import `petal-steps-products.csv` (in this repo) into Google Sheets: **File → Import → Upload**. This is your starting catalogue — 29 styles with prices and per-size stock.
2. In Google Sheets: **File → Share → Publish to web** → choose the sheet → **Comma-separated values (.csv)** → Publish. Copy the URL.
3. Add the URL as an environment variable named `PRODUCTS_SHEET_CSV_URL`:
   - Locally: copy `.env.example` to `.env.local` and paste the URL.
   - On Vercel: Project → Settings → Environment Variables.
4. Redeploy (or restart `npm run dev`). Check `/api/products` — it should show `"source": "sheet"`.

### Day-to-day admin (no code)

Edit the Google Sheet — changes appear on the website within ~5 minutes:

- **Change a price** — edit the `price` cell (ZMW, e.g. `550`).
- **Update stock** — edit `stock_35` … `stock_45` (pairs per EU size). Set to `0` when a size sells out; it disappears from the site.
- **Hide a style** — set `active` to `FALSE`. Set back to `TRUE` to show it again.
- **Add a style** — add a row: unique `sku`, `name`, `color`, `category` (`matte` / `glossy` / `statement` / `red-bottom`), `price`, `photo`, `description`, `active=TRUE`, and stock per size.
- **Photos** — `photo` is a filename in `public/products/` (e.g. `image12.jpg`) or a full `https://` image URL. To use a brand-new photo file, it must be added to `public/products/` in the repo (ask your developer), or paste a hosted image URL instead.
- Only people you share the sheet with (edit access) can change the shop. Everyone else can only view the website.

Keep the header row exactly as-is — the website matches columns by name.

### Alternative: your stock-take sheet also works

If you publish a stock-take sheet instead — one row per size with columns like `COLOR,SIZE,COUNT,MODEL` — the site reads live stock from it and fills in name, price, photo and description from the built-in catalogue by matching `MODEL` to `sku`. Handy when your existing stock sheet is the thing you update every day:

- **Update stock** — edit `COUNT` for the size row; set to `0` when a size sells out.
- **New style** — a `MODEL` that isn't in the site catalogue is skipped until it gets a name and price. Add `NAME` and `PRICE` columns to the sheet to sell it immediately, or ask your developer to add it to the catalogue (photos live in the repo).
- **Overrides** — optional `NAME`, `PRICE`, `CATEGORY`, `PHOTO`, `DESCRIPTION` and `ACTIVE` columns override the catalogue for that `MODEL` (first non-empty value wins). `ACTIVE=FALSE` hides the style.
- **Not on the sheet** — catalogue styles with no rows on the sheet are hidden (the sheet is the stock truth).

## Stock admin (`/admin`) — mark sold from the site

A passcode-protected page at `/admin` lists every style with per-size counts: **Mark sold** records a sale, **Remove** takes a pair off available stock without counting revenue, and `+` restocks. Each action can be undone. If a sale was recorded by mistake after its toast disappears, Activity has a persistent **Not sold** correction that removes it from reports and revenue without changing current stock. Writes go through a small Google Apps Script you deploy once on your spreadsheet — the published CSV is read-only, so the script is the write path. Changes reach the storefront within seconds.

### One-time setup (in your Google account)

1. Open your inventory spreadsheet → **Extensions → Apps Script**. Replace the editor contents with `scripts/stock_writer.gs` from this repo and save.
2. **Project Settings (⚙) → Script Properties → Add script property**: name `STOCK_TOKEN`, value = any long random string (keep it — you'll use it twice).
3. **Deploy → New deployment** → type **Web app** → **Execute as: Me** → **Who has access: Anyone** → **Deploy**. Authorize when prompted. Copy the **Web app URL** (ends in `/exec`).
4. Set environment variables (locally in `.env.local` and in Vercel):
   - `ADMIN_PASSCODE` — the password you sign in with at `/admin`
   - `STOCK_WRITER_URL` — the `/exec` URL from step 3
   - `STOCK_WRITER_TOKEN` — the same `STOCK_TOKEN` value from step 2
5. Before the first photo upload, select `authorizeDrive` in the Apps Script function dropdown and click **Run**. Review and allow the Google Drive permission when prompted. Then deploy a **New version** with **Execute as: Me**; this one-time authorization enables the admin Upload image button.
5. Redeploy/restart, then open `/admin`.

The script supports both sheet layouts: your stock-take format (`MODEL`/`SIZE`/`COUNT` rows — it updates the matching row's `COUNT`, or appends a row when restocking a size that never had one) and the catalogue format (`stock_35`…`stock_45` columns).

### Editing product details from `/admin`

Each style also has an **Edit** button that opens a form for name, colour, price, category, photo and description. Saves write override columns (`NAME`, `PRICE`, `CATEGORY`, `PHOTO`, `DESCRIPTION`, `COLOUR`) onto the model's first sheet row — the sheet wins over the built-in catalogue, and clearing a value back to empty restores the catalogue default.

> Apps Script web apps serve the deployed version, not the latest saved code. After updating `stock_writer.gs` you must redeploy: **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The `/exec` URL stays the same.

To change the passcode or token later: update the env vars and redeploy (the script keeps running — `STOCK_TOKEN` must match `STOCK_WRITER_TOKEN`).

### Reports, receipts and backups

`/admin` has the following tabs:

- **Dashboard** — the landing view: KPI cards (pairs in stock, sold today, order taps today, revenue today), low-stock alerts (≤5 pairs), a dead-stock list (styles never sold in the log), and quick links.
- **Stock** — the size grid described above. Every stock-change toast carries an **Undo** action that posts the inverse write; use Activity's **Not sold** correction for an older mistaken sale.
- **Analytics** — 7/14/30-day ranges over the LOG + RECEIPTS + SUBSCRIBERS tabs: daily sold-vs-taps trend, top models sold vs interest, EU-size demand, payment mix, referral-source and area splits, subscriber growth, repeat customers by phone; CSV export on the main tables. Receipt sections need `kind=receipts` in the writer (latest `stock_writer.gs`, New-version redeploy); the panel warns until it's live.
- **Add style** — create a brand-new style (style code, name, colour, price, category, photo + starting stock per EU size); it writes new rows to the sheet and goes live within ~a minute. Below the form is a **bulk CSV import**: download the template, fill one row per style in Google Sheets or Excel (File → Download → CSV), upload, review the validation preview, and import — bad rows are flagged and skipped, each row reports its own result.
- **Reports** — a per-day breakdown of pairs marked sold per model, WhatsApp-order "interest" taps (logged when a client taps *Send order on WhatsApp* in their bag), and restocks. Data comes from a `LOG` tab the script auto-creates in the same spreadsheet.
- **Activity** — the auditable LOG history, including stock changes, taps, admin events, and persistent corrections. A `void sold ...` entry pairs with its original sale so corrected sales do not count toward reports, revenue, leads, or digest totals.
- **Receipts** — generate a numbered receipt (`PS-0001`, `PS-0002`, …) matching the shop's printed receipt pad: client name (autocomplete from past receipts, repeat-customer badge on a known phone), items (quick-add from live stock), amount with amount-in-words auto-fill, method, area/city, referral source and balance. Receipts are stored in a `RECEIPTS` tab and each gets a public shareable link (`/receipt/PS-0001`) you can send the client via WhatsApp or email — the form's *Send via WhatsApp* button opens the chat with the link, and entering a client email sends them a copy automatically. Interim receipts until ZRA smart invoicing is integrated.
- **Compliance** — the admin **compliance** tab keeps an append-only `RECEIPT_REGISTER`, `RECEIPT_EXCEPTIONS`, `FILING_PERIODS`, `FILING_EVIDENCE`, and `DAILY_RECONCILIATIONS` record beside the operational receipts. Sync existing digital receipts, register physical receipts, attach receipt photos, optionally scan a photo for an OCR draft, record verified gaps or data-quality issues, resolve exceptions with an explanation, reconcile each day's cash/mobile-money/bank totals, review gross turnover, export the ledger plus memo, save a period for review, and approve it only after exceptions are resolved. OCR is advisory only and requires human confirmation; receipt photos are stored as evidence. The planning tax figure is advisory; enter the actual TaxOnline amount before recording submission and payment references. The writer creates these tabs automatically on first use.
- **Physical-book operation** — the system-generated Receipts tab is hidden from the admin navigation. Use Compliance to record receipts from the physical book; the underlying `RECEIPTS` data and read APIs remain available for historical analytics and migration support.
- **Sale evidence rule** — before marking stock as Sold, register the physical receipt in Compliance with status **Valid sale** and attach its photo. The stock writer rejects a new sale if the receipt is missing, unverified, or has no attached evidence photo. Historical sales can still be backfilled from Compliance without changing their original stock or revenue records.
- **Receipt evidence editing** — Compliance lists attached receipt photos for the selected period and lets an admin replace an unclear or incorrect image without changing the receipt number, status, amount, or date.
- **Sale evidence requirement** — every new `sold` stock action requires a physical/digital receipt number, which is stamped into the immutable sale log. Sales reports show a count of older sales missing receipt evidence; `remove` actions do not require a receipt because they are not sales. One receipt number may be used for multiple shoes in a multi-item sale.
- **Historical sale backfill** — Compliance lists older sold rows without receipt evidence and lets an admin link a verified receipt number to the exact sale timestamp/model/size. The append-only link changes no stock, revenue, or original log row.
- **Petty Cash** — Admin → Petty Cash records small-cash expenses, top-ups, returns, and adjustments with receipt evidence, approval/payment states, search, and cash-count reconciliation. The physical cashbook and receipts remain the source record; the module is an audited management and reconciliation layer.
- **Petty Cash in digests** — daily, weekly, and monthly Apps Script reports include paid/reconciled petty-cash totals, category totals, and pending entries for the configured digest recipients.
- **All Records** — Admin → Records provides one searchable, period-filtered view of activity, operational receipts, physical-book Compliance records, reconciliations, and Petty Cash entries, with CSV, Excel-compatible `.xls`, and PDF export.
- **Strict validation** — write boundaries reject invalid calendar dates, future dates/periods, date-period mismatches, malformed amounts, unsupported statuses, invalid evidence URLs, invalid receipt/email data, out-of-range shoe sizes, duplicate import sizes, and invalid petty-cash state transitions. The Apps Script writer repeats these checks because it is the authoritative mutation boundary.
- **Admin navigation optimization** — the existing top menu remains the primary admin navigation, now sticky and horizontally scrollable with accessible active states; press `/` for global style/SKU search and section jumps, and use the Dashboard Action Centre for low-stock, missing-evidence, and data-read warnings.
- **Admin Assistant** — Admin → Assistant provides a protected read-only operations assistant for low stock, sales evidence, petty-cash approvals, and receipt records. It uses an optional OpenAI-compatible provider configured with `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL`; without a provider key it uses safe deterministic answers, and it has no write capability.
- **Assistant bubble** — A floating Ask button opens the same protected read-only assistant from any Admin section; Escape and Close dismiss it without adding write actions.
- **Audio lookbook** — The storefront lookbook offers short browser speech narration for each editorial caption; it is an enhancement only and does not change WhatsApp ordering.
- **Admin workflow polish** — Records includes saved operational views (This month, Needs approval, Missing evidence), a detail drawer with source/evidence context, safe bulk export selection, and responsive mobile quick actions for Stock, Petty Cash, and Assistant.
- **Outcome-based operations** — Dashboard tracks interest-to-sale conversion, open lead follow-ups, unanswered helper questions, payment-question demand, and unmet-demand taps where requested sizes are unavailable. Leads can be marked open, contacted, waiting, converted, or closed; follow-ups are append-only and never record a sale automatically. The public helper logs only a bounded question, topic, and answered signal so repeated questions can improve FAQs without collecting extra customer identity.
- **Digest** — configure comma-separated sales-digest recipients, enable or disable the daily trigger, and send a deliberate test email from the UI. Saving this tab updates the Apps Script `REPORT_EMAILS` property; the test sends a real email to every configured recipient.
- **Compliance Calendar** — Admin → Digest tracks accountant-confirmed NAPSA, PAYE, ZRA, NHIMA, PACRA, levy, permit, and Workers’ Compensation obligations with due dates, owners, status, notes, and evidence links. Open entries overdue or due within 30 days are included in daily, weekly, monthly, and test digest emails. It is a reminder/preparation layer only; official portals, source records, and accountant sign-off remain authoritative.
- Recurring calendar entries automatically create the next open monthly, quarterly, or annual instance when the current one is marked Filed, so recurring NAPSA/PAYE work does not require manual re-entry.
- **Market Brief** — Admin → Digest records public Reddit, YouTube, TikTok, and other research with source links, findings, suggested content angles, and review status. New and approved findings from the last 30 days are included in digest emails; publishing decisions remain human-approved and no customer or private-platform data is imported.
- **Automated Market Brief** — Add `MONID_API_KEY` to Apps Script project properties, then enable daily research and configure topics in Admin → Digest. The scheduled collector uses Monid’s public free Reddit, YouTube, and TikTok endpoints, deduplicates source URLs, and saves all results as New for human review. Run `installTriggers()` once after deployment to install the daily research trigger.
- **Market insight summary** — Admin → Digest aggregates the last 30 days of New and Approved findings by channel and topic, counts Zambia/Lusaka-area signals, and shows source-linked highlights. The same directional summary appears in daily, weekly, monthly, and test digest emails; it is research evidence, not verified market statistics.
- The automated collector also searches permitted public Instagram and Facebook web results through Monid’s free web-search endpoint, restricted to those domains. These are public indexed signals, not private feed access or authenticated platform data.
- **Mailing list** — Petal List subscribers (see below).

### Daily email digest + sheet backup

The `/admin` → **Digest** tab configures the daily sales digest without opening Apps Script. Enter the recipients, choose whether the daily trigger is enabled, click **Save digest settings**, and use **Send test email** only when you intend to send a real test message.

The remaining weekly/monthly digest and backup triggers can be installed once:

1. Apps Script → **Triggers (⏰ clock icon, left rail)** → **+ Add Trigger**:
   - `dailyDigest` → event source **Time-driven** → **Day timer** → pick an evening slot (e.g. 21:00–22:00). Emails the day's sold/restock/interest counts and receipt revenue.

   Easier: run `installTriggers()` once from the editor — it (re)creates `dailyDigest` (daily ~21:00), `weeklyDigest` (Sunday ~20:00), `monthlyDigest` (1st ~08:00) and `backupSheet` (Sunday ~06:00).
   - `backupSheet` → **Time-driven** → **Week timer** (or Day timer for daily backups) → pick a time. Emails every tab as CSV attachments.
2. All digest emails use the comma-separated Script Property `REPORT_EMAILS` if set, otherwise the legacy `REPORT_EMAIL`, otherwise the script owner's Gmail. For multiple recipients, set `REPORT_EMAILS` to `tumelodanmwaba@gmail.com,sipho94@gmail.com,guuysensei@gmail.com` under **Project Settings → Script properties**.
3. First run asks for Gmail/send-mail authorization — approve once.

### WhatsApp Cloud API (optional upgrade)

Admin "text customer" buttons work today via wa.me links (they open your own WhatsApp). To send directly from the app — and to log inbound customer messages into the Activity tab — wire up Meta's WhatsApp Cloud API:

1. Meta for Developers → your app → WhatsApp → API Setup: get the **Phone number ID** and create a **permanent system-user access token** with `whatsapp_business_messaging`.
2. Set Vercel env vars: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` (any random string you invent).
3. Meta → WhatsApp → Configuration → Webhook: URL `https://<site>/api/whatsapp/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`, subscribe to **messages**.

Until then `/api/admin/send-update` returns a wa.me link and the admin UI opens your WhatsApp — zero behavior change. Note Meta only delivers free-form text within 24h of the customer's last message; outside that window an approved template is required (`waSendTemplate` is already in `src/lib/whatsapp.ts`).

> Apps Script web apps serve the deployed version, not the latest saved code. After updating `stock_writer.gs` you must redeploy: **Deploy → Manage deployments → ✎ → Version: New version → Deploy**. The `/exec` URL stays the same.

## Deploy (Vercel)

1. Push this repo to GitHub (already at `OrisonWorks/PetalStepsTM`).
2. At [vercel.com](https://vercel.com) → Add New Project → import the repo. Framework preset: **Next.js** (auto-detected). No build settings to change.
3. Add `PRODUCTS_SHEET_CSV_URL` in Environment Variables (see above).
4. Deploy. Every future `git push` to `main` auto-redeploys; sheet edits need no redeploy.

## FAQs + mailing list

- The homepage **FAQs** section answers ordering, payment and delivery questions in text, and the three policy card images open full-size on tap.
- The **Petal List** subscribe form writes each email to a `SUBSCRIBERS` tab on the sheet via the writer's `subscribe` action (deduped). The **mailing list** tab in `/admin` lists them (via `kind=subscribers`) with a one-click "copy all emails". Requires the latest `stock_writer.gs` deployed (New version) — until then signups and the admin tab return an error.

## Notes

- Checkout builds a WhatsApp message to the official number — no online payments, stock is confirmed manually on WhatsApp as per shop policy.
- Remotion promo: `npm run remotion:studio`, render with `npm run remotion:render`.
- **Explainable decision signals** — The read-only Admin Assistant scores lead follow-up priority, payment-evidence risk, compliance urgency, and Market Brief local relevance with explicit reasons and confidence. These are decision aids, not automatic approvals, writes, or verified market statistics.
- **Human decision evaluation** — After an Assistant answer, Admin can mark it Correct or Needs correction and optionally save the expected answer. Feedback is stored as an evaluation-only log event for future rule review; it cannot change stock, sales, receipts, payments, cash, compliance, or customer records.
- **Operations Knowledge Map** — Admin → Assistant displays source-grounded rules for WhatsApp-only ordering, physical-book records, sale evidence, lead follow-up, compliance preparation, and Market Brief research. Policy answers include the relevant source and guardrail; the map is read-only context, not an automation engine.
- **Optional Admin Assistant voice** — Admin → Assistant can use browser voice input and read answers aloud when the browser supports those APIs. Audio is not stored by Petal Steps, text answers and citations remain visible, and the Assistant remains read-only; browser speech services may apply their own processing policies.
- **Executable safeguard tests** — `npm test` runs Node's built-in test runner against the policy contract for interest-versus-sale semantics, sale evidence requirements, historical backfill invariants, consent-limited lead context, and knowledge-map source/guardrail coverage.
- **Analytics snapshot** — Admin → Analytics can export a date-bounded, aggregated JSON snapshot for later BigQuery ingestion. It includes schema version, source timestamp, demand by size/channel, operational metrics, and data-quality flags; names, phone numbers, and operational writes are excluded.
- **Sheet-authoritative analytics mirror** — `scripts/analytics_mirror.py` loads that JSON snapshot into rebuildable DuckDB tables for local analysis or an open-source BI tool. Install the optional dependency from `requirements-analytics.txt`; the importer validates the source/privacy contract, never calls Apps Script, and never writes to Google Sheets.
- **Optional PostgreSQL recovery mirror** — `scripts/analytics_postgres.py` loads the same privacy-limited snapshot into PostgreSQL tables inside a transaction. PostgreSQL WAL can then protect the mirror against server crashes and support replication/backups; Google Sheets and physical records remain authoritative. Set `DATABASE_URL` or pass `--dsn`; credentials are never stored in snapshots or printed.
- **Weekly analytics review** — Admin → Analytics shows the last seven days of sales, WhatsApp order taps, restocks, follow-up updates, estimated revenue, top style, referral channel, and review prompts. The scheduled weekly digest includes the same privacy-safe summary; redeploy `stock_writer.gs` as a new Apps Script version before relying on the email addition.
- **Digest test coverage** — Admin → Digest → Send test digest includes a seven-day analytics delivery check, while the scheduled weekly digest uses the full netted review.
- **Campaign sandbox** — Admin → Campaign Sandbox builds a mobile-friendly draft from copy and opaque product references, then creates a shareable `/preview/campaign` link for phone playtesting. Set `CAMPAIGN_PREVIEW_SECRET` in Vercel before generating links; legacy SKU links remain readable for compatibility, while new links do not expose SKUs. Preview links do not publish campaigns, send WhatsApp messages, expose private records, or change live stock.
- **Shot storyboard drafts** — Campaign Sandbox can now edit each selected style's caption, camera movement, and duration, then show the ordered storyboard in the shareable draft preview. This is a planning/playtest layer only; it does not render, publish, message customers, or change stock.
- **Visual shot playtest** — The shareable draft preview now includes a mobile-friendly visual playtest with previous/next shot controls, product imagery, timing, camera movement, and captions. It remains a local draft interaction only; it does not render video, publish campaigns, message customers, or mutate operations.
- **Provider-neutral shot manifest** — The visual playtest can download a versioned JSON manifest with opaque product references, public image paths, ordered shot metadata, and `status: "draft"`. A human can later choose Remotion or another renderer; no video provider is called by this export.
- **Lead context** — Admin → Leads can expand a consent-aware timeline for an open style/size demand record, showing prior interest taps and follow-up statuses. Daily digests include recent follow-up updates without sending customer contact details; messaging and sale recording remain human-approved.