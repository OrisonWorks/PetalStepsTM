/**
 * Petal Steps — stock writer endpoint.
 *
 * Deploy once on the shop's Google Sheet:
 *   1. Extensions → Apps Script → paste this file.
 *   2. Project Settings (gear) → Script Properties → add:
 *        STOCK_TOKEN = <any long random string>   (same value as STOCK_WRITER_TOKEN env)
 *   3. Deploy → New deployment → type "Web app" → Execute as: Me →
 *      Who has access: Anyone → Deploy. Copy the /exec URL into
 *      STOCK_WRITER_URL.
 *
 * POST JSON body: { token, model, size, set? , delta?, action?: "remove",
 *   undo?: boolean, undoAction?: "remove" }
 * POST JSON body: { token, action: "voidSale", model, size, targetTs,
 *   targetNote } — corrects a mistakenly recorded sale without changing stock.
 *   - `set` writes an absolute count; otherwise `delta` (default -1) is applied,
 *     clamped at 0.
 * POST JSON body: { token, action: "updateProduct", model, fields }
 *   - `fields` may set: name, price, category, description, photo, colour,
 *     active. Columns are created if missing; only provided keys are written,
 *     always to the model's first row (the site reads first non-empty value).
 * POST JSON body: { token, action: "logEvent", event, model, size?, note? }
 *   - Appends a row to the LOG tab: TS, ACTION, MODEL, SIZE, NOTE.
 *     event is "interest" (client tapped order on WhatsApp) or
 *     "assistant_feedback" (human evaluation only); sold/restock writes
 *     are logged automatically.
 * POST JSON body: { token, action: "createReceipt", fields }
 *   - Appends to the RECEIPTS tab and returns an auto-numbered PS-#### id.
 * POST JSON body: { token, action: "sendReceiptEmail", email, subject, body }
 *   - Sends the receipt text via MailApp (to the address given).
 * POST JSON body: { token, action: "subscribe", email }
 *   - Appends to the SUBSCRIBERS tab (TS, EMAIL), deduped — the newsletter.
 * POST JSON body: { token, action: "sendNewsletter", subject, html, text? }
 *   - Sends the newsletter to every SUBSCRIBERS address until the daily
 *     Gmail quota runs out; returns {sent, failed, remaining}. Rows whose
 *     STATUS column is marked (e.g. "stop") are skipped; a LAST_BATCH
 *     marker stops a quota-interrupted rerun resending the same message
 *     (the batch key hashes the full subject + text + html, so a later
 *     same-subject campaign still reaches everyone).
 * POST JSON body: { token, action: "unsubscribe", email }
 *   - Marks the SUBSCRIBERS row STATUS=stop so future sends skip it.
 * GET /exec?token=…&kind=log&n=300 — last n LOG rows as JSON.
 * GET /exec?token=…&kind=receipt&no=PS-0001 — one receipt row as JSON.
 * GET /exec?token=…&kind=receipts — all receipt rows (keys stripped).
 * GET /exec?token=…&kind=subscribers — SUBSCRIBERS rows (TS, EMAIL) as JSON.
 * GET /exec?token=…&kind=leads — order taps (model+size) never followed
 *   by a sale — a follow-up/demand list.
 *
 * Time-driven triggers — run installTriggers() ONCE from the editor
 * (Run ▶). It creates/updates:
 *   dailyDigest()   — emails the day's sales/interest summary, ~21:00
 *   weeklyDigest()  — emails the last-7-days rollup, Sunday ~20:00
 *   monthlyDigest() — emails the previous month's rollup, 1st ~08:00
 *   backupSheet()   — emails every tab as CSV attachments, Sunday ~06:00
 * Both mail REPORT_EMAIL (Script Property) or fall back to the owner.
 *
 * Stock-take layout (one row per size): finds every row matching MODEL+SIZE,
 * treats the summed COUNT as the live count, writes the new count to the first
 * row and zeroes duplicates. Restocking a size with no row appends one.
 * Catalogue layout (one row per sku): updates the stock_<size> column.
 * A script lock serializes writes so overlapping sales can't lose updates;
 * SpreadsheetApp.flush() before releasing the lock ensures the write is
 * committed before the next writer reads.
 */
function doPost(e) {
  const out = (o) =>
    ContentService.createTextOutput(JSON.stringify(o)).setMimeType(
      ContentService.MimeType.JSON
    );
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const token = PropertiesService.getScriptProperties().getProperty(
      "STOCK_TOKEN"
    );
    if (!token || body.token !== token)
      return out({ ok: false, error: "unauthorized" });

    if (body.action === "voidSale") return voidSale(body, out);
    if (body.action === "restoreSale") return restoreSale(body, out);
    if (body.action === "updateProduct")
      return updateProduct(body, out);
    if (body.action === "createProduct")
      return createProduct(body, out);
    if (body.action === "logEvent") return logEvent(body, out);
    if (body.action === "subscribe") return subscribeEmail(body, out);
    if (body.action === "createReceipt") return createReceipt(body, out);
    if (body.action === "sendReceiptEmail")
      return sendReceiptEmail(body, out);
    if (body.action === "sendNewsletter")
      return sendNewsletter(body, out);
    if (body.action === "unsubscribe")
      return unsubscribeEmail(body, out);
    if (body.action === "uploadPhoto") return uploadPhoto(body, out);
    if (body.action === "registerReceipt")
      return registerReceipt(body, out);
    if (body.action === "updateReceiptEvidence")
      return updateReceiptEvidence(body, out);
    if (body.action === "syncReceiptRegister")
      return syncReceiptRegister(body, out);
    if (body.action === "recordReceiptException")
      return recordReceiptException(body, out);
    if (body.action === "resolveReceiptException")
      return resolveReceiptException(body, out);
    if (body.action === "closeFilingPeriod")
      return closeFilingPeriod(body, out);
    if (body.action === "addFilingEvidence")
      return addFilingEvidence(body, out);
    if (body.action === "recordDailyReconciliation")
      return recordDailyReconciliation(body, out);
    if (body.action === "createPettyCash")
      return createPettyCash(body, out);
    if (body.action === "updatePettyCashStatus")
      return updatePettyCashStatus(body, out);
    if (body.action === "recordPettyCashReconciliation")
      return recordPettyCashReconciliation(body, out);
    if (body.action === "linkSaleReceipt")
      return linkSaleReceipt(body, out);
    if (body.action === "updateDigestSettings")
      return updateDigestSettings(body, out);
    if (body.action === "sendDigestTest")
      return sendDigestTest(body, out);
    if (body.action === "upsertComplianceCalendar")
      return upsertComplianceCalendar(body, out);
    if (body.action === "upsertMarketBrief")
      return upsertMarketBrief(body, out);
    if (body.action === "refreshMarketBrief")
      return refreshMarketBrief(body, out);
    if (body.action === "updateMarketBriefSettings")
      return updateMarketBriefSettings(body, out);

    const model = String(body.model || "").trim();
    const size = Number(body.size);
    if (!model || !Number.isInteger(size) || size < 35 || size > 45)
      return out({ ok: false, error: "model and a valid EU size (35-45) are required" });
    if (body.set != null && (!Number.isInteger(Number(body.set)) || Number(body.set) < 0))
      return out({ ok: false, error: "set must be a non-negative whole number" });
    if (body.delta != null && (!Number.isInteger(Number(body.delta)) || Number(body.delta) === 0))
      return out({ ok: false, error: "delta must be a non-zero whole number" });

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
    try {
      const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
      const ss = sheet.getParent();
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map((h) =>
        String(h).trim().toLowerCase().replace(/\s+/g, "_")
      );
      const modelCol =
        headers.indexOf("model") >= 0
          ? headers.indexOf("model")
          : headers.indexOf("sku");
      const sizeCol = headers.indexOf("size");
      const countCol =
        headers.indexOf("count") >= 0
          ? headers.indexOf("count")
          : headers.indexOf("qty");
      const colorCol = headers.indexOf("color");
      const priceCol = headers.indexOf("price");

      const rowIdxs = [];
      let colIdx = -1;
      if (modelCol >= 0 && sizeCol >= 0 && countCol >= 0) {
        // stock-take layout
        for (let i = 1; i < data.length; i++) {
          if (
            String(data[i][modelCol]).trim() === model &&
            parseInt(data[i][sizeCol], 10) === size
          )
            rowIdxs.push(i);
        }
        colIdx = countCol;
        if (rowIdxs.length === 0) {
          // size never stocked: append a row so restock works
          const applySet =
            body.set != null
              ? Math.max(0, parseInt(body.set, 10) || 0)
              : Math.max(0, body.delta || -1);
          if (applySet <= 0)
            return out({ ok: false, error: "row not found", model, size });
          const newRow = new Array(data[0].length).fill("");
          if (colorCol >= 0) newRow[colorCol] = "";
          newRow[sizeCol] = size;
          newRow[countCol] = applySet;
          newRow[modelCol] = model;
          sheet.appendRow(newRow);
          appendLog_(body.undo ? "undo" : "restock", model, size,
            "0→" + applySet + priceSuffix_(data, modelCol, model, priceCol));
          return out({
            ok: true,
            model,
            size,
            previous: 0,
            count: applySet,
            appended: true,
          });
        }
      } else if (modelCol >= 0) {
        // catalogue layout
        colIdx = headers.indexOf("stock_" + size);
        if (colIdx < 0)
          return out({ ok: false, error: "no stock_" + size + " column" });
        for (let i = 1; i < data.length; i++) {
          if (String(data[i][modelCol]).trim() === model) rowIdxs.push(i);
        }
      } else {
        return out({ ok: false, error: "unrecognized sheet layout" });
      }
      if (rowIdxs.length === 0)
        return out({ ok: false, error: "row not found", model, size });

      const current = rowIdxs.reduce(
        (sum, i) => sum + (parseInt(data[i][colIdx], 10) || 0),
        0
      );
      const next =
        body.set != null
          ? Math.max(0, parseInt(body.set, 10) || 0)
          : Math.max(0, current + (body.delta || -1));
      if (!body.undo && !body.action && next < current) {
        const receiptNo = String(body.receiptNo || "").trim();
        if (!receiptNo)
          return out({ ok: false, error: "receipt number required for every sale" });
        ensureComplianceSheets_(ss);
        const receiptRows = sheetRows_(ss, "RECEIPT_REGISTER");
        const exactReceipt = receiptRows.find(
          (r) => String(r.receipt_no || "").trim() === receiptNo
        );
        const equivalentReceipts = receiptRows.filter(
          (r) => receiptKey_(r.receipt_no) === receiptKey_(receiptNo)
        );
        if (!exactReceipt && equivalentReceipts.length > 1)
          return out({ ok: false, error: "receipt number is ambiguous; use the exact registered number" });
        const receipt = exactReceipt || equivalentReceipts[0];
        if (!receipt)
          return out({ ok: false, error: "register this physical receipt in Compliance before recording the sale" });
        if (String(receipt.status || "").trim() !== "valid")
          return out({ ok: false, error: "the receipt must have Valid sale status in Compliance before recording the sale" });
        const receiptEvidence = String(receipt.evidence_url || "").trim();
        const registeredReceiptKey = receiptKey_(receipt.receipt_no);
        const filingEvidence = sheetRows_(ss, "FILING_EVIDENCE").some(
          (r) =>
            receiptKey_(String(r.name || "").trim().replace(/^Receipt\s+/i, "")) === registeredReceiptKey &&
            String(r.content_url || "").trim()
        );
        if (!receiptEvidence && !filingEvidence)
          return out({ ok: false, error: "attach a photo of the physical receipt in Compliance before recording the sale" });
      }
      sheet.getRange(rowIdxs[0] + 1, colIdx + 1).setValue(next);
      for (let k = 1; k < rowIdxs.length; k++)
        sheet.getRange(rowIdxs[k] + 1, colIdx + 1).setValue(0);
      // Stamp the sale-time price into the note so revenue stays correct
      // after later price edits — "0→1 · K450". Legacy rows lack the suffix
      // and the app falls back to the current list price.
      const event = body.undo
        ? "undo"
        : body.action === "remove"
          ? "remove"
          : next < current
            ? "sold"
            : "restock";
      const note = current + "→" + next +
        (body.undo && body.undoAction === "remove" ? " · remove" : "") +
        priceSuffix_(data, modelCol, model, priceCol) +
        (!body.undo && !body.action && next < current ? " · receipt " + String(body.receiptNo).trim() : "");
      appendLog_(event, model, size, note);
      return out({ ok: true, model, size, previous: current, count: next });
    } finally {
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function receiptKey_(value) {
  const text = String(value || "").trim();
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, "") : text;
}

// Writes product metadata overrides (name/price/category/description/photo/
// colour/active) into the model's first row, creating columns when missing.
// The site's parser prefers these sheet values over the built-in catalogue.
function updateProduct(body, out) {
  const model = String(body.model || "").trim();
  const fields = body.fields;
  if (!model || !fields || typeof fields !== "object")
    return out({ ok: false, error: "model and fields required" });
  if (!bounded_(fields.name, 120, false) || !bounded_(fields.category, 60, false) ||
      !bounded_(fields.description, 1000, false) || !bounded_(fields.photo, 1000, false) ||
      !bounded_(fields.colour, 80, false))
    return out({ ok: false, error: "product text fields are too long" });
  const ALLOWED = [
    "name",
    "price",
    "category",
    "description",
    "photo",
    "colour",
    "active",
  ];
  const supplied = Object.keys(fields);
  if (!supplied.length || supplied.some((key) => !ALLOWED.includes(key)))
    return out({ ok: false, error: "only supported product fields may be updated" });
  if (fields.name != null && !bounded_(fields.name, 120, true))
    return out({ ok: false, error: "name must be 1-120 characters" });
  if (fields.price != null && (!/^\d{1,7}$/.test(String(fields.price).trim()) || Number(fields.price) <= 0))
    return out({ ok: false, error: "price must be a positive whole number" });
  if (fields.active != null && !["true", "false", "1", "0", "yes", "no"].includes(String(fields.active).trim().toLowerCase()))
    return out({ ok: false, error: "active must be true or false" });
  const fieldLimits = { category: 60, description: 1000, photo: 1000, colour: 80 };
  for (const key in fieldLimits) {
    if (fields[key] != null && !bounded_(fields[key], fieldLimits[key], false))
      return out({ ok: false, error: key + " is too long" });
  }

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) =>
      String(h).trim().toLowerCase().replace(/\s+/g, "_")
    );
    const modelCol =
      headers.indexOf("model") >= 0
        ? headers.indexOf("model")
        : headers.indexOf("sku");
    if (modelCol < 0)
      return out({ ok: false, error: "no model/sku column" });
    let rowIdx = -1;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][modelCol]).trim() === model) {
        rowIdx = i;
        break;
      }
    }
    if (rowIdx < 0) return out({ ok: false, error: "row not found", model });

    let nextCol = data[0].length;
    const written = {};
    for (const key of ALLOWED) {
      if (fields[key] == null) continue;
      let value = String(fields[key]).trim();
      // A leading =, +, -, @ would be stored as a live formula; the
      // apostrophe prefix forces a literal cell (not displayed).
      if (/^[=+\-@]/.test(value)) value = "'" + value;
      let col = headers.indexOf(key);
      if (col < 0) {
        col = nextCol;
        headers.push(key);
        sheet.getRange(1, col + 1).setValue(key.toUpperCase());
        nextCol++;
      }
      sheet.getRange(rowIdx + 1, col + 1).setValue(value);
      written[key] = value;
    }
    return out({ ok: true, model, updated: written });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// POST { action: "createProduct", model, fields: {name, price, category,
// colour, photo, description}, sizes: [{size, count}, ...] }
// Adds a brand-new style: one stock-take row per size (colour goes in the
// per-row COLOR column), metadata overrides on the first new row. The
// parser prefers these sheet values, so the style is live without a
// catalogue entry.
function createProduct(body, out) {
  const model = String(body.model || "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(model))
    return out({ ok: false, error: "model: 2-30 letters/digits/-/_" });
  const fields = body.fields || {};
  if (!String(fields.name || "").trim())
    return out({ ok: false, error: "name required" });
  if (!bounded_(fields.name, 120, true) || !bounded_(fields.category, 60, false) ||
      !bounded_(fields.description, 1000, false) || !bounded_(fields.photo, 1000, false) ||
      !bounded_(fields.colour, 80, false))
    return out({ ok: false, error: "product text fields are too long" });
  const price = Number(String(fields.price || "").trim());
  if (!Number.isInteger(price) || !(price > 0)) return out({ ok: false, error: "price must be a positive whole number" });
  // The storefront parser only reads EU 35–45 stock — outside sizes would
  // create a style it can never show.
  const sizes = (Array.isArray(body.sizes) ? body.sizes : [])
    .map((s) => ({
      size: Number(s && s.size),
      count: Number(s && s.count),
    }))
    .filter((s) => Number.isInteger(s.size) && s.size >= 35 && s.size <= 45 &&
      Number.isInteger(s.count) && s.count > 0);
  if (sizes.length === 0)
    return out({ ok: false, error: "at least one size with stock required" });
  if (new Set(sizes.map((s) => s.size)).size !== sizes.length)
    return out({ ok: false, error: "each size may appear only once" });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) =>
      String(h).trim().toLowerCase().replace(/\s+/g, "_")
    );
    // Match exactly the headers the storefront parser reads — accepting
    // SKU/QTY here would write rows the site can't see.
    const modelCol = headers.indexOf("model");
    const sizeCol = headers.indexOf("size");
    const countCol = headers.indexOf("count");
    const colorCol = headers.indexOf("color");
    if (modelCol < 0 || sizeCol < 0 || countCol < 0)
      return out({ ok: false, error: "needs stock-take layout (MODEL/SIZE/COUNT)" });
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][modelCol]).trim() === model)
        return out({ ok: false, error: "model already exists", model });
    }

    let nextCol = data[0].length;
    const ensureCol = (key) => {
      let col = headers.indexOf(key);
      if (col < 0) {
        col = nextCol;
        headers.push(key);
        sheet.getRange(1, col + 1).setValue(key.toUpperCase());
        nextCol++;
      }
      return col;
    };

    const firstRow = sheet.getLastRow() + 1;
    for (const s of sizes) {
      const row = new Array(nextCol).fill("");
      if (colorCol >= 0) row[colorCol] = safe_(fields.colour || "");
      row[sizeCol] = s.size;
      row[countCol] = s.count;
      row[modelCol] = model;
      sheet.appendRow(row);
    }
    // Metadata overrides on the first appended row — same mechanism
    // updateProduct uses.
    const OVERRIDE = ["name", "price", "category", "description", "photo"];
    for (const key of OVERRIDE) {
      if (fields[key] == null || String(fields[key]).trim() === "") continue;
      const col = ensureCol(key);
      sheet.getRange(firstRow, col + 1).setValue(safe_(fields[key]));
    }
    appendLog_(
      "restock",
      model,
      "",
      "new style · " + sizes.map((s) => "EU" + s.size + "×" + s.count).join(", ")
    );
    return out({ ok: true, model, sizes });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// ---------- shared helpers ----------

// Finds a tab by name, creating it with the given header row when missing.
function getOrCreate_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sheet;
}

// " · K450" when the row carries a positive price — empty otherwise.
// Price lives on the model's first row in the stock-take layout, so the
// sale-time price must be read across all of the model's rows — matching
// how the sheet parser resolves it.
function priceSuffix_(data, modelCol, model, priceCol) {
  if (priceCol < 0) return "";
  for (let i = 1; i < data.length; i++) {
    if (modelCol >= 0 && String(data[i][modelCol]).trim() !== model) continue;
    const price = parseFloat(String(data[i][priceCol] || "").replace(/[^0-9.]/g, ""));
    if (price > 0) return " · K" + price;
  }
  return "";
}

// Appends one LOG row: TS, ACTION, MODEL, SIZE, NOTE. Never throws — a
// failed log must not fail the stock write it trails (a reported failure
// would invite a retry that double-counts the sale).
function appendLog_(action, model, size, note) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreate_(ss, "LOG", ["TS", "ACTION", "MODEL", "SIZE", "NOTE"]);
    sheet.appendRow([
      new Date(),
      safe_(action),
      safe_(model),
      size == null ? "" : safe_(size),
      safe_(note || ""),
    ]);
    return true;
  } catch (err) {
    // deliberately swallowed — see comment above
    return false;
  }
}

// Prefixes formula-leading characters so values can't execute in the sheet.
function safe_(value) {
  let v = String(value).trim();
  if (/^[=+\-@]/.test(v)) v = "'" + v;
  return v;
}

function bounded_(value, max, required) {
  const text = String(value == null ? "" : value).trim();
  return (!required || text.length > 0) && text.length <= max;
}

function isoDate_(value) {
  const text = String(value == null ? "" : value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const date = new Date(text + "T00:00:00Z");
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return "";
  return text;
}

function dateNotFuture_(value) {
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  return value && value <= today;
}

function money_(value, positive) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  if (!isFinite(number) || number < 0 || (positive && number <= 0)) return null;
  return Math.round(number * 100) / 100;
}

function httpUrl_(value) {
  return /^https?:\/\/\S+$/i.test(String(value == null ? "" : value).trim());
}

// Small stable hash (djb2) for campaign keys — identical input always
// gives the same key, so newsletter retries resume the same campaign.
function hash_(s) {
  let h = 5381;
  const str = String(s);
  for (let i = 0; i < str.length; i++) h = (h * 33 + str.charCodeAt(i)) >>> 0;
  return h.toString(16);
}

// Returns a tab's data rows as objects keyed by header name.
function sheetRows_(ss, name) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0].map((h) => String(h).trim().toLowerCase());
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = {};
    headers.forEach((h, c) => {
      row[h] = data[i][c] instanceof Date
        ? Utilities.formatDate(
            data[i][c],
            Session.getScriptTimeZone(),
            "yyyy-MM-dd'T'HH:mm:ss"
          )
        : String(data[i][c]);
    });
    rows.push(row);
  }
  return rows;
}

function ensureComplianceSheets_(ss) {
  getOrCreate_(ss, "RECEIPT_REGISTER", [
    "ID", "RECEIPT_NO", "SOURCE", "ISSUE_DATE", "PERIOD", "STATUS",
    "CLIENT", "AMOUNT", "ITEMS", "PAYMENT_METHOD", "NOTES",
    "CREATED_TS", "UPDATED_TS", "EVIDENCE_URL"
  ]);
  getOrCreate_(ss, "RECEIPT_EXCEPTIONS", [
    "ID", "PERIOD", "RECEIPT_NO", "TYPE", "SEVERITY", "DETAILS",
    "STATUS", "RESOLUTION", "CREATED_TS", "RESOLVED_TS"
  ]);
  getOrCreate_(ss, "FILING_PERIODS", [
    "PERIOD", "STATUS", "GROSS_TURNOVER", "RECEIPT_COUNT",
    "EXCEPTION_COUNT", "TAX_METHOD", "CALCULATED_TAX",
    "APPROVED_BY", "APPROVED_TS", "ACK_REF", "PAYMENT_REF", "NOTES"
  ]);
  getOrCreate_(ss, "FILING_EVIDENCE", [
    "ID", "PERIOD", "TYPE", "NAME", "CONTENT_URL", "CREATED_TS"
  ]);
  getOrCreate_(ss, "DAILY_RECONCILIATIONS", [
    "ID", "DATE", "PERIOD", "RECEIPT_TOTAL", "CASH_TOTAL",
    "MOBILE_MONEY_TOTAL", "BANK_TOTAL", "OUTSTANDING_TOTAL",
    "DIFFERENCE", "STATUS", "NOTES", "CREATED_TS"
  ]);
  getOrCreate_(ss, "SALE_EVIDENCE", [
    "ID", "SALE_TS", "MODEL", "SIZE", "RECEIPT_NO",
    "EVIDENCE_URL", "NOTES", "CREATED_TS"
  ]);
  getOrCreate_(ss, "COMPLIANCE_CALENDAR", [
    "ID", "OBLIGATION", "AUTHORITY", "FREQUENCY", "DUE_DATE", "APPLIES",
    "OWNER", "STATUS", "NOTES", "EVIDENCE_URL", "CREATED_TS", "UPDATED_TS"
  ]);
}

function ensurePettyCashSheets_(ss) {
  getOrCreate_(ss, "PETTY_CASH", [
    "ID", "DATE", "PERIOD", "TYPE", "CATEGORY", "PAYEE", "PURPOSE",
    "AMOUNT", "PAYMENT_SOURCE", "STATUS", "RECEIPT_URL", "SUBMITTED_BY",
    "APPROVED_BY", "APPROVED_TS", "PAID_TS", "NOTES", "CREATED_TS", "UPDATED_TS"
  ]);
  getOrCreate_(ss, "PETTY_CASH_RECONCILIATIONS", [
    "ID", "DATE", "PERIOD", "OPENING_BALANCE", "TOP_UPS", "EXPENSES",
    "RETURNS", "EXPECTED_BALANCE", "COUNTED_BALANCE", "DIFFERENCE",
    "STATUS", "NOTES", "CREATED_TS"
  ]);
}

function id_() {
  return Utilities.getUuid().replace(/-/g, "").slice(0, 16);
}

function period_(value) {
  const p = String(value || "").trim();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(p) ? p : "";
}

function periodNotFuture_(value) {
  const current = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM");
  return value && value <= current;
}

function appendComplianceRow_(ss, name, headers, values) {
  const sheet = getOrCreate_(ss, name, headers);
  sheet.appendRow(values);
  return true;
}

function registerReceipt(body, out) {
  const f = body.fields || {};
  const no = String(f.receiptNo || "").trim();
  const date = isoDate_(f.issueDate);
  const period = period_(f.period || date.slice(0, 7));
  const status = String(f.status || "valid").trim();
  const amount = money_(f.amount, false);
  if (!no || no.length > 80 || !date || !dateNotFuture_(date) || !period ||
      !periodNotFuture_(period) || period !== date.slice(0, 7) || amount === null)
    return out({ ok: false, error: "receipt number, valid non-future issue date, matching period, and amount required" });
  if (f.evidenceUrl && !httpUrl_(f.evidenceUrl))
    return out({ ok: false, error: "evidence URL must be a valid http(s) URL" });
  if (!bounded_(f.client, 160, false) || !bounded_(f.items, 1500, false) ||
      !bounded_(f.notes, 1000, false))
    return out({ ok: false, error: "receipt text fields are too long" });
  if (!["valid", "unused", "void", "reissued", "needs_review"].includes(status))
    return out({ ok: false, error: "invalid receipt status" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const rows = sheetRows_(ss, "RECEIPT_REGISTER");
    if (rows.some((r) => receiptKey_(r.receipt_no) === receiptKey_(no)))
      return out({ ok: false, error: "receipt already registered" });
    const now = new Date();
    appendComplianceRow_(ss, "RECEIPT_REGISTER", [
      "ID", "RECEIPT_NO", "SOURCE", "ISSUE_DATE", "PERIOD", "STATUS",
      "CLIENT", "AMOUNT", "ITEMS", "PAYMENT_METHOD", "NOTES",
      "CREATED_TS", "UPDATED_TS", "EVIDENCE_URL"
    ], [
      id_(), safe_(no), safe_(f.source || "physical"), safe_(date), safe_(period),
      safe_(status), safe_(f.client || ""), amount, safe_(f.items || ""),
      safe_(f.method || ""), safe_(f.notes || ""), now, now, safe_(f.evidenceUrl || "")
    ]);
    return out({ ok: true, receiptNo: no });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function updateReceiptEvidence(body, out) {
  const f = body.fields || {};
  const no = String(f.receiptNo || "").trim();
  const url = String(f.evidenceUrl || "").trim();
  if (!no || !url || !httpUrl_(url)) return out({ ok: false, error: "receipt number and a valid evidence URL required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const register = ss.getSheetByName("RECEIPT_REGISTER");
    const data = register.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const noCol = headers.indexOf("receipt_no");
    const evidenceCol = headers.indexOf("evidence_url");
    const exactRowIndex = data.findIndex(
      (row, i) => i > 0 && String(row[noCol]).trim() === no
    );
    const equivalentRows = data.reduce((matches, row, i) => {
      if (i > 0 && receiptKey_(row[noCol]) === receiptKey_(no)) matches.push(i);
      return matches;
    }, []);
    if (exactRowIndex < 0 && equivalentRows.length > 1)
      return out({ ok: false, error: "receipt number is ambiguous; use the exact registered number" });
    const rowIndex = exactRowIndex >= 0 ? exactRowIndex : equivalentRows[0];
    if (rowIndex < 0) return out({ ok: false, error: "receipt not found" });
    register.getRange(rowIndex + 1, evidenceCol + 1).setValue(safe_(url));
    const evidence = ss.getSheetByName("FILING_EVIDENCE");
    const evidenceData = evidence.getDataRange().getValues();
    const evidenceHeaders = evidenceData[0].map((h) => String(h).trim().toLowerCase());
    const nameCol = evidenceHeaders.indexOf("name");
    const contentCol = evidenceHeaders.indexOf("content_url");
    const evidenceRow = evidenceData.findIndex(
      (row, i) => i > 0 && String(row[nameCol]).trim() === "Receipt " + no
    );
    if (evidenceRow >= 0) evidence.getRange(evidenceRow + 1, contentCol + 1).setValue(safe_(url));
    return out({ ok: true, receiptNo: no, evidenceUrl: url });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function syncReceiptRegister(body, out) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const register = sheetRows_(ss, "RECEIPT_REGISTER");
    const known = new Set(register.map((r) => String(r.receipt_no)));
    const receipts = sheetRows_(ss, "RECEIPTS");
    const sheet = ss.getSheetByName("RECEIPT_REGISTER");
    let added = 0;
    receipts.forEach((r) => {
      const no = String(r.no || "").trim();
      if (!no || known.has(no)) return;
      const date = String(r.date || "").slice(0, 10);
      if (!date) return;
      sheet.appendRow([
        id_(), safe_(no), "digital", safe_(date), safe_(date.slice(0, 7)),
        "valid", safe_(r.client || ""), parseInt(String(r.amount || "").replace(/[^0-9]/g, ""), 10) || 0,
        safe_(r.items || ""), safe_(r.method || ""), safe_(r.note || ""),
        new Date(), new Date(), ""
      ]);
      known.add(no);
      added++;
    });
    return out({ ok: true, added });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function recordReceiptException(body, out) {
  const f = body.fields || {};
  const period = period_(f.period);
  const receiptNo = String(f.receiptNo || "").trim();
  const type = String(f.type || "").trim();
  const details = String(f.details || "").trim();
  if (!period || !periodNotFuture_(period) || !type || type.length > 80 ||
      !["review", "warning", "critical"].includes(String(f.severity || "review")) ||
      !details || details.length > 2000)
    return out({ ok: false, error: "period, type and details required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const now = new Date();
    appendComplianceRow_(ss, "RECEIPT_EXCEPTIONS", [
      "ID", "PERIOD", "RECEIPT_NO", "TYPE", "SEVERITY", "DETAILS",
      "STATUS", "RESOLUTION", "CREATED_TS", "RESOLVED_TS"
    ], [
      id_(), safe_(period), safe_(receiptNo), safe_(type),
      safe_(f.severity || "review"), safe_(details), "open", "", now, ""
    ]);
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function resolveReceiptException(body, out) {
  const f = body.fields || {};
  const id = String(f.id || "").trim();
  const resolution = String(f.resolution || "").trim();
  if (!id || !resolution) return out({ ok: false, error: "exception id and resolution required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const sheet = ss.getSheetByName("RECEIPT_EXCEPTIONS");
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const idCol = headers.indexOf("id");
    const statusCol = headers.indexOf("status");
    const resolutionCol = headers.indexOf("resolution");
    const resolvedCol = headers.indexOf("resolved_ts");
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][idCol]) !== id) continue;
      if (String(data[i][statusCol]).toLowerCase() === "resolved")
        return out({ ok: false, error: "exception already resolved" });
      sheet.getRange(i + 1, statusCol + 1).setValue("resolved");
      sheet.getRange(i + 1, resolutionCol + 1).setValue(safe_(resolution));
      sheet.getRange(i + 1, resolvedCol + 1).setValue(new Date());
      return out({ ok: true });
    }
    return out({ ok: false, error: "exception not found" });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function closeFilingPeriod(body, out) {
  const f = body.fields || {};
  const period = period_(f.period);
  const status = String(f.status || "review").trim();
  if (!period || !periodNotFuture_(period) || !["review", "approved", "submitted"].includes(status))
    return out({ ok: false, error: "valid period and status required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const existing = sheetRows_(ss, "FILING_PERIODS");
    const sheet = ss.getSheetByName("FILING_PERIODS");
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
    const rowIndex = existing.findIndex((r) => String(r.period) === period);
    const previous = rowIndex >= 0 ? existing[rowIndex] : {};
    const calculatedTaxRaw = String(f.calculatedTax || "").replace(/,/g, "").trim();
    const calculatedTax = calculatedTaxRaw === "" ? 0 : Number(calculatedTaxRaw);
    const grossTurnover = money_(f.grossTurnover, false);
    const receiptCount = Number(f.receiptCount);
    const exceptionCount = Number(f.exceptionCount);
    if (grossTurnover === null || !Number.isInteger(receiptCount) || receiptCount < 0 ||
        !Number.isInteger(exceptionCount) || exceptionCount < 0 ||
        !isFinite(calculatedTax) || calculatedTax < 0)
      return out({ ok: false, error: "filing totals must be valid non-negative numbers" });
    const values = {
      period, status, gross_turnover: grossTurnover,
      receipt_count: receiptCount,
      exception_count: exceptionCount,
      tax_method: String(f.taxMethod || "manual_review"),
      calculated_tax: Number.isFinite(calculatedTax) && calculatedTax >= 0 ? calculatedTax : 0,
      approved_by: String(f.approvedBy || ""),
      approved_ts: status === "approved" || status === "submitted" ? new Date() : "",
      ack_ref: Object.prototype.hasOwnProperty.call(f, "ackRef") ? String(f.ackRef || "") : String(previous.ack_ref || ""),
      payment_ref: Object.prototype.hasOwnProperty.call(f, "paymentRef") ? String(f.paymentRef || "") : String(previous.payment_ref || ""),
      notes: String(f.notes || "")
    };
    const row = headers.map((h) => values[h] == null ? "" : values[h]);
    if (rowIndex >= 0) sheet.getRange(rowIndex + 2, 1, 1, row.length).setValues([row]);
    else sheet.appendRow(row);
    return out({ ok: true, period, status });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function addFilingEvidence(body, out) {
  const f = body.fields || {};
  const period = period_(f.period);
  const name = String(f.name || "").trim();
  const type = String(f.type || "document").trim();
  const url = String(f.contentUrl || "").trim();
  if (!period || !periodNotFuture_(period) || !name || name.length > 200 ||
      (url && !httpUrl_(url)))
    return out({ ok: false, error: "period and evidence name required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    appendComplianceRow_(ss, "FILING_EVIDENCE", [
      "ID", "PERIOD", "TYPE", "NAME", "CONTENT_URL", "CREATED_TS"
    ], [id_(), safe_(period), safe_(type), safe_(name), safe_(url), new Date()]);
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function recordDailyReconciliation(body, out) {
  const f = body.fields || {};
  const date = isoDate_(f.date);
  const period = period_(f.period);
  if (!date || !dateNotFuture_(date) || !period || !periodNotFuture_(period) || period !== date.slice(0, 7))
    return out({ ok: false, error: "valid non-future date and matching period required" });
  const receiptTotal = money_(f.receiptTotal, false);
  const cashTotal = money_(f.cashTotal, false);
  const mobileMoneyTotal = money_(f.mobileMoneyTotal, false);
  const bankTotal = money_(f.bankTotal, false);
  const outstandingTotal = money_(f.outstandingTotal, false);
  if ([receiptTotal, cashTotal, mobileMoneyTotal, bankTotal, outstandingTotal].some((n) => n === null))
    return out({ ok: false, error: "reconciliation totals must be valid non-negative amounts" });
  const difference = receiptTotal - cashTotal - mobileMoneyTotal - bankTotal - outstandingTotal;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    appendComplianceRow_(ss, "DAILY_RECONCILIATIONS", [
      "ID", "DATE", "PERIOD", "RECEIPT_TOTAL", "CASH_TOTAL",
      "MOBILE_MONEY_TOTAL", "BANK_TOTAL", "OUTSTANDING_TOTAL",
      "DIFFERENCE", "STATUS", "NOTES", "CREATED_TS"
    ], [
      id_(), safe_(date), safe_(period), receiptTotal, cashTotal,
      mobileMoneyTotal, bankTotal, outstandingTotal, difference,
      Math.abs(difference) < 0.01 ? "matched" : "exception",
      safe_(String(f.notes || "")), new Date()
    ]);
    return out({ ok: true, difference });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function createPettyCash(body, out) {
  const f = body.fields || {};
  const date = isoDate_(f.date);
  const period = period_(f.period || date.slice(0, 7));
  const type = String(f.type || "expense").trim();
  const category = String(f.category || "").trim();
  const amount = money_(f.amount, true);
  const status = String(f.status || "submitted").trim();
  if (!date || !dateNotFuture_(date) || !period || !periodNotFuture_(period) ||
      period !== date.slice(0, 7) || !category || category.length > 80 || amount === null)
    return out({ ok: false, error: "valid non-future date, matching period, category and positive amount required" });
  if (!bounded_(f.payee, 160, false) || !bounded_(f.purpose, 500, true) ||
      !bounded_(f.notes, 1000, false))
    return out({ ok: false, error: "petty cash text fields are invalid or too long" });
  if (!["expense", "top_up", "return", "adjustment"].includes(type))
    return out({ ok: false, error: "invalid petty cash type" });
  if (!["draft", "submitted"].includes(status))
    return out({ ok: false, error: "new petty cash entries must be Draft or Submitted" });
  if (type === "expense" && status === "submitted" && !String(f.receiptUrl || "").trim())
    return out({ ok: false, error: "attach the expense receipt before submitting" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensurePettyCashSheets_(ss);
    const now = new Date();
    const id = id_();
    appendComplianceRow_(ss, "PETTY_CASH", [
      "ID", "DATE", "PERIOD", "TYPE", "CATEGORY", "PAYEE", "PURPOSE",
      "AMOUNT", "PAYMENT_SOURCE", "STATUS", "RECEIPT_URL", "SUBMITTED_BY",
      "APPROVED_BY", "APPROVED_TS", "PAID_TS", "NOTES", "CREATED_TS", "UPDATED_TS"
    ], [
      id, safe_(date), safe_(period), safe_(type), safe_(category),
      safe_(f.payee || ""), safe_(f.purpose || ""), amount,
      safe_(f.paymentSource || "petty cash"), safe_(status),
      safe_(f.receiptUrl || ""), safe_(f.submittedBy || "admin"),
      "", "", "", safe_(f.notes || ""), now, now
    ]);
    return out({ ok: true, id, status });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function updatePettyCashStatus(body, out) {
  const f = body.fields || {};
  const id = String(f.id || "").trim();
  const next = String(f.status || "").trim();
  if (!id || !["submitted", "approved", "paid", "reconciled", "rejected", "void"].includes(next))
    return out({ ok: false, error: "valid petty cash id and status required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensurePettyCashSheets_(ss);
    const sheet = ss.getSheetByName("PETTY_CASH");
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const col = (name) => headers.indexOf(name);
    const row = data.findIndex((r, i) => i > 0 && String(r[col("id")]).trim() === id);
    if (row < 0) return out({ ok: false, error: "petty cash entry not found" });
    const current = String(data[row][col("status")] || "").trim();
    const allowed = {
      draft: ["submitted", "void"],
      submitted: ["approved", "rejected", "void"],
      approved: ["paid", "rejected", "void"],
      paid: ["reconciled"],
      reconciled: [],
      rejected: [],
      void: [],
    };
    if (!(allowed[current] || []).includes(next))
      return out({ ok: false, error: `cannot change ${current || "entry"} to ${next}` });
    if (next === "submitted" && current === "draft" &&
        String(data[row][col("type")] || "") === "expense" &&
        !String(data[row][col("receipt_url")] || "").trim())
      return out({ ok: false, error: "attach the expense receipt before submitting" });
    const now = new Date();
    sheet.getRange(row + 1, col("status") + 1).setValue(safe_(next));
    sheet.getRange(row + 1, col("updated_ts") + 1).setValue(now);
    if (next === "approved") {
      sheet.getRange(row + 1, col("approved_by") + 1).setValue(safe_(f.approvedBy || "admin"));
      sheet.getRange(row + 1, col("approved_ts") + 1).setValue(now);
    }
    if (next === "paid") sheet.getRange(row + 1, col("paid_ts") + 1).setValue(now);
    if (f.notes) sheet.getRange(row + 1, col("notes") + 1).setValue(safe_(f.notes));
    return out({ ok: true, id, status: next });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function recordPettyCashReconciliation(body, out) {
  const f = body.fields || {};
  const date = isoDate_(f.date);
  const period = period_(f.period || date.slice(0, 7));
  const opening = money_(f.openingBalance, false);
  const counted = money_(f.countedBalance, false);
  if (!date || !dateNotFuture_(date) || !period || !periodNotFuture_(period) || period !== date.slice(0, 7) ||
      opening === null || counted === null)
    return out({ ok: false, error: "valid non-future date, matching period, opening balance and counted balance required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensurePettyCashSheets_(ss);
    const entries = sheetRows_(ss, "PETTY_CASH").filter((r) =>
      String(r.period) === period && String(r.date) <= date &&
      ["paid", "reconciled"].includes(String(r.status))
    );
    const sum = (type) => entries.filter((r) => String(r.type) === type)
      .reduce((total, r) => total + (Number(r.amount) || 0), 0);
    const topUps = sum("top_up");
    const expenses = sum("expense");
    const returns = sum("return");
    const expected = opening + topUps - expenses + returns;
    const difference = counted - expected;
    appendComplianceRow_(ss, "PETTY_CASH_RECONCILIATIONS", [
      "ID", "DATE", "PERIOD", "OPENING_BALANCE", "TOP_UPS", "EXPENSES",
      "RETURNS", "EXPECTED_BALANCE", "COUNTED_BALANCE", "DIFFERENCE",
      "STATUS", "NOTES", "CREATED_TS"
    ], [
      id_(), safe_(date), safe_(period), opening, topUps, expenses, returns,
      expected, counted, difference, Math.abs(difference) < 0.01 ? "matched" : "exception",
      safe_(f.notes || ""), new Date()
    ]);
    return out({ ok: true, expected, difference });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function linkSaleReceipt(body, out) {
  const f = body.fields || {};
  const saleTs = String(f.saleTs || "").trim();
  const model = String(f.model || "").trim();
  const size = String(f.size || "").trim();
  const receiptNo = String(f.receiptNo || "").trim();
  if (!saleTs || !model || !size || !receiptNo)
    return out({ ok: false, error: "sale timestamp, model, size, and receipt number required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const saleExists = sheetRows_(ss, "LOG").some((r) =>
      r.action === "sold" && String(r.ts) === saleTs &&
      String(r.model) === model && String(r.size) === size
    );
    if (!saleExists) return out({ ok: false, error: "historical sale not found" });
    const receipts = sheetRows_(ss, "RECEIPT_REGISTER");
    const exact = receipts.find((r) => String(r.receipt_no).trim() === receiptNo);
    const equivalent = receipts.filter((r) => receiptKey_(r.receipt_no) === receiptKey_(receiptNo));
    const receipt = exact || (equivalent.length === 1 ? equivalent[0] : null);
    if (!receipt || String(receipt.status || "") !== "valid")
      return out({ ok: false, error: "sale evidence must use a registered Valid sale receipt" });
    const filingPhoto = sheetRows_(ss, "FILING_EVIDENCE").find((r) =>
      receiptKey_(String(r.name || "").replace(/^Receipt\s+/i, "").trim()) === receiptKey_(receipt.receipt_no) &&
      String(r.content_url || "").trim()
    );
    if (!String(receipt.evidence_url || "").trim() && !filingPhoto)
      return out({ ok: false, error: "sale evidence requires a receipt photo" });
    const existing = sheetRows_(ss, "SALE_EVIDENCE");
    if (existing.some((r) =>
      String(r.sale_ts) === saleTs && String(r.model) === model && String(r.size) === size
    )) return out({ ok: false, error: "sale already has receipt evidence" });
    const evidenceUrl = String(f.evidenceUrl || "").trim() ||
      String(receipt.evidence_url || "").trim() || String(filingPhoto.content_url || "").trim();
    if (!httpUrl_(evidenceUrl))
      return out({ ok: false, error: "sale evidence requires a valid receipt photo URL" });
    appendComplianceRow_(ss, "SALE_EVIDENCE", [
      "ID", "SALE_TS", "MODEL", "SIZE", "RECEIPT_NO",
      "EVIDENCE_URL", "NOTES", "CREATED_TS"
    ], [id_(), safe_(saleTs), safe_(model), safe_(size), safe_(receiptNo),
      safe_(evidenceUrl), safe_(String(f.notes || "")), new Date()]);
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Corrects a mistakenly recorded sale after the short-lived stock toast has
// disappeared. This is a log correction only: current stock is unchanged.
function voidSale(body, out) {
  const model = String(body.model || "").trim();
  const size = String(body.size || "").trim();
  const targetTs = String(body.targetTs || "").trim();
  const targetNote = String(body.targetNote || "").trim();
  if (!model || !size || !targetTs || !targetNote)
    return out({ ok: false, error: "target sale required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const rows = sheetRows_(SpreadsheetApp.getActiveSpreadsheet(), "LOG");
    const targetIndex = rows.findIndex((r) =>
      r.action === "sold" &&
      String(r.model) === model &&
      String(r.size) === size &&
      String(r.ts) === targetTs &&
      String(r.note) === targetNote
    );
    if (targetIndex < 0) return out({ ok: false, error: "sale not found" });
    const pairedSales = new Set();
    for (let i = rows.length - 1; i >= 0; i--) {
      const v = rows[i];
      if (v.action !== "void" || String(v.model) !== model || String(v.size) !== size) continue;
      const marker = String(v.note || "");
      const match = /^void sold (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(marker);
      if (!match) continue;
      for (let j = i - 1; j >= 0; j--) {
        const o = rows[j];
        if (pairedSales.has(j) || o.action !== "sold" || String(o.model) !== model ||
            String(o.size) !== size || String(o.note) !== match[2]) continue;
        if (match[1] && String(o.ts) !== match[1]) continue;
        pairedSales.add(j);
        break;
      }
    }
    if (pairedSales.has(targetIndex))
      return out({ ok: false, error: "sale already corrected" });
    const marker = "void sold " + targetTs + " " + targetNote;
    if (!appendLog_("void", model, size, marker))
      return out({ ok: false, error: "correction failed" });
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Reverses a mistaken "not sold" correction without changing current stock.
function restoreSale(body, out) {
  const model = String(body.model || "").trim();
  const size = String(body.size || "").trim();
  const targetTs = String(body.targetTs || "").trim();
  const targetNote = String(body.targetNote || "").trim();
  if (!model || !size || !targetTs || !targetNote)
    return out({ ok: false, error: "target sale required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const rows = sheetRows_(SpreadsheetApp.getActiveSpreadsheet(), "LOG");
    const target = rows.find((r) =>
      r.action === "sold" &&
      String(r.model) === model &&
      String(r.size) === size &&
      String(r.ts) === targetTs &&
      String(r.note) === targetNote
    );
    if (!target) return out({ ok: false, error: "sale not found" });
    const marker = "void sold " + target.ts + " " + target.note;
    if (!rows.some((r) =>
      r.action === "void" &&
      String(r.model) === model &&
      String(r.size) === size &&
      (String(r.note) === marker || String(r.note) === "void sold " + target.note)
    ))
      return out({ ok: false, error: "sale is not corrected" });
    const restoreMarker = "unvoid sold " + target.ts + " " + target.note;
    if (rows.some((r) =>
      r.action === "unvoid" &&
      String(r.model) === model &&
      String(r.size) === size &&
      String(r.note) === restoreMarker
    ))
      return out({ ok: false, error: "sale already restored" });
    if (!appendLog_("unvoid", model, size, restoreMarker))
      return out({ ok: false, error: "restore failed" });
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// ---------- event log ----------

// POST { action: "logEvent", event, model, size?, note? }
// "interest" events come from public site taps; assistant_feedback records
// human evaluation of read-only guidance. Sold/restock are written
// automatically by the stock path — those events are accepted here too only
// so the API surface stays simple; the app never sends them directly.
function logEvent(body, out) {
  const event = String(body.event || "").trim();
  const model = String(body.model || "").trim();
  if (!["interest", "sold", "restock", "edit", "create", "receipt", "unsubscribe", "compliance", "whatsapp", "question", "lead_followup", "assistant_feedback"].includes(event))
    return out({ ok: false, error: "unknown event" });
  if (!model) return out({ ok: false, error: "model required" });
  if (model.length > 80) return out({ ok: false, error: "model is too long" });
  if (body.size !== "" && body.size != null &&
      (!Number.isInteger(Number(body.size)) || Number(body.size) < 35 || Number(body.size) > 45))
    return out({ ok: false, error: "size must be an EU size from 35 to 45" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const logged = appendLog_(event, model, body.size || "",
      safe_(String(body.note || "")).slice(0, 300));
    // Unlike stock writes (which must not fail on a log failure), an
    // interest event IS the log write — report it honestly.
    if (!logged) return out({ ok: false, error: "log write failed" });
    return out({ ok: true });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// ---------- mailing list ----------

// POST { action: "subscribe", email } → appends to a SUBSCRIBERS tab
// (TS, EMAIL), deduped case-insensitively. Public-facing (the site's
// newsletter form) so it does as little as possible.
function subscribeEmail(body, out) {
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 320)
    return out({ ok: false, error: "invalid email" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreate_(ss, "SUBSCRIBERS", ["TS", "EMAIL"]);
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const emailCol = headers.indexOf("email");
    const statusCol = headers.indexOf("status");
    let exists = false;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][emailCol]).trim().toLowerCase() === email) {
        exists = true;
        // A resubscribe after opting out clears the stop marker.
        if (statusCol >= 0 && String(data[i][statusCol]).trim()) {
          sheet.getRange(i + 1, statusCol + 1).setValue("");
          sheet.getRange(i + 1, 1).setValue(new Date());
          SpreadsheetApp.flush();
        }
        break;
      }
    }
    if (!exists) {
      sheet.appendRow([new Date(), safe_(email)]);
      SpreadsheetApp.flush();
    }
    return out({ ok: true, email, already: exists });
  } finally {
    lock.releaseLock();
  }
}

// POST { action: "unsubscribe", email } → marks STATUS=stop on the
// SUBSCRIBERS row (a suppression, not a deletion — the address stays for
// dedupe, and resubscribing clears the marker).
function unsubscribeEmail(body, out) {
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))
    return out({ ok: false, error: "invalid email" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreate_(ss, "SUBSCRIBERS", ["TS", "EMAIL"]);
    const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
    const colOf = (name) => {
      let col = header.lastIndexOf(name);
      if (col < 0) {
        col = header.length;
        header.push(name);
        sheet.getRange(1, col + 1).setValue(name.toUpperCase());
      }
      return col;
    };
    const emailCol = header.indexOf("email");
    const statusCol = colOf("status");
    const data = sheet.getDataRange().getValues();
    let found = false;
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][emailCol]).trim().toLowerCase() === email) {
        sheet.getRange(i + 1, statusCol + 1).setValue("stop");
        found = true;
        break;
      }
    }
    if (!found) {
      // Row to mark stop on even when the address isn't on file — a
      // later re-add via subscribe clears it.
      const row = new Array(statusCol + 1).fill("");
      row[0] = new Date();
      row[emailCol] = safe_(email);
      row[statusCol] = "stop";
      sheet.appendRow(row);
    }
    SpreadsheetApp.flush();
    return out({ ok: true, email });
  } finally {
    lock.releaseLock();
  }
}

// ---------- receipts ----------

// POST { action: "createReceipt", fields: { client, phone, items, amount,
// words, method, balance, note } } → { ok, no: "PS-0007" }
// items is a plain-text lines blob; words is amount-in-words (site-generated).
function createReceipt(body, out) {
  const f = body.fields || {};
  const amount = money_(f.amount, true);
  if (amount === null) return out({ ok: false, error: "amount must be a positive number" });
  if (!bounded_(f.client, 160, true))
    return out({ ok: false, error: "client name required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreate_(ss, "RECEIPTS", [
      "NO", "DATE", "CLIENT", "PHONE", "ITEMS", "AMOUNT",
      "WORDS", "METHOD", "BALANCE", "NOTE", "KEY",
    ]);
    // Write every field under its own header — a pre-existing tab may be
    // missing KEY or have columns in a different order, and positional
    // writes would land values under the wrong headers. One setValues
    // call keeps the write atomic: no half-written receipt on failure.
    const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
    const colOf = (name) => {
      // lastIndexOf matches sheetRows_, which lets the last duplicate
      // header win — writing the first would leave the read column empty.
      let col = header.lastIndexOf(name);
      if (col < 0) {
        col = header.length;
        header.push(name);
        sheet.getRange(1, col + 1).setValue(name.toUpperCase());
      }
      return col;
    };
    const no =
      "PS-" + String(sheet.getLastRow()).padStart(4, "0");
    // Unguessable per-receipt key — the public /receipt/<no>?k=<key> link
    // needs it, so sequential numbers can't be enumerated.
    const key = Utilities.getUuid().replace(/-/g, "").slice(0, 12);
    const row = [];
    const put = (name, value) => {
      row[colOf(name)] = value;
    };
    put("no", no);
    put("date", new Date());
    put("client", safe_(f.client));
    put("phone", safe_(f.phone || ""));
    put("items", safe_(String(f.items || "")).slice(0, 1500));
    put("amount", amount);
    put("words", safe_(String(f.words || "")).slice(0, 200));
    put("method", safe_(String(f.method || "")));
    put("balance", safe_(String(f.balance || "")));
    put("note", safe_(String(f.note || "")).slice(0, 300));
    put("area", safe_(String(f.area || "")).slice(0, 100));
    put("heard", safe_(String(f.heard || "")).slice(0, 60));
    put("key", key);
    for (let c = 0; c < row.length; c++) if (row[c] === undefined) row[c] = "";
    const rowNum = sheet.getLastRow() + 1;
    sheet.getRange(rowNum, 1, 1, row.length).setValues([row]);
    return out({ ok: true, no, key });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// POST { action: "sendReceiptEmail", email, subject, body }
function sendReceiptEmail(body, out) {
  const email = String(body.email || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return out({ ok: false, error: "valid email required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    MailApp.sendEmail(
      email,
      safe_(String(body.subject || "Petal Steps receipt")).slice(0, 200),
      String(body.body || "").slice(0, 8000)
    );
    return out({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

// ---------- newsletter ----------

// POST { action: "uploadPhoto", mime, data }
// Saves a product photo to a shared "petalsteps-photos" Drive folder
// (anyone-with-link can view) and returns an embeddable URL. `data` is
// base64, with or without a data: prefix.
function uploadPhoto(body, out) {
  const data = String(body.data || "");
  const mime = String(body.mime || "").trim() || "image/jpeg";
  if (!/^image\/(png|jpe?g|webp|gif|avif)$/.test(mime))
    return out({ ok: false, error: "unsupported image type" });
  const b64 = data.includes(",")
    ? data.slice(data.indexOf(",") + 1)
    : data;
  if (!b64) return out({ ok: false, error: "no image data" });
  if (b64.length > 8 * 1024 * 1024)
    return out({ ok: false, error: "image too large" });
  const ext = mime.split("/")[1].replace("jpeg", "jpg");
  const name = "product-" + Utilities.getUuid() + "." + ext;
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime, name);
  const file = photoFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return out({
    ok: true,
    id: file.getId(),
    url: "https://lh3.googleusercontent.com/d/" + file.getId(),
  });
}

function photoFolder_() {
  const it = DriveApp.getFoldersByName("petalsteps-photos");
  return it.hasNext() ? it.next() : DriveApp.createFolder("petalsteps-photos");
}

// Run once from the Apps Script editor to grant Drive authorization before
// the web app's first upload. Safe to rerun; it does not create duplicates.
function authorizeDrive() {
  const folder = photoFolder_();
  Logger.log("Drive access is authorized. Folder: " + folder.getName());
}

// POST { action: "sendNewsletter", subject, html, text? }
// Sends to every SUBSCRIBERS row. Free Gmail sends ~100 recipients/day —
// MailApp.getRemainingDailyQuota() gates the loop so a big list degrades
// to a partial send the caller can rerun tomorrow, not an error. Rows
// with a STATUS value (e.g. "stop") are skipped; each send stamps
// LAST_BATCH with a key hashed from the full subject+text+html, so a
// quota-interrupted rerun continues where it stopped — while any NEW
// content (same subject, different message or photo) has a different
// key and sends to all.
function sendNewsletter(body, out) {
  const subject = safe_(String(body.subject || "").trim()).slice(0, 200);
  const html = String(body.html || "").slice(0, 60000);
  const text = String(body.text || "").slice(0, 20000);
  if (!subject) return out({ ok: false, error: "subject required" });
  if (!html && !text) return out({ ok: false, error: "html or text required" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = getOrCreate_(ss, "SUBSCRIBERS", ["TS", "EMAIL"]);
    const header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
      .map((h) => String(h).trim().toLowerCase());
    const colOf = (name) => {
      let col = header.lastIndexOf(name);
      if (col < 0) {
        col = header.length;
        header.push(name);
        sheet.getRange(1, col + 1).setValue(name.toUpperCase());
      }
      return col;
    };
    const emailCol = header.indexOf("email");
    const statusCol = colOf("status");
    const batchCol = colOf("last_batch");
    // Campaign identity = hash of the FULL delivered content (subject +
    // text + html), not the subject alone: rerunning the same send
    // resumes it, while any content change — a different message, a new
    // featured photo — gets a different key and reaches everyone.
    const batchKey = hash_(subject + "|" + text + "|" + html);
    const data = sheet.getDataRange().getValues();
    let eligible = 0;
    let sent = 0;
    let failed = 0;
    for (let i = 1; i < data.length; i++) {
      const email = String(data[i][emailCol] || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) continue;
      if (String(data[i][statusCol] || "").trim()) continue; // opted out
      if (String(data[i][batchCol] || "").trim() === batchKey) continue; // got this send
      eligible++;
      if (MailApp.getRemainingDailyQuota() <= 0) continue;
      try {
        const plain = text || "View this email in a browser-capable client — Petal Steps.";
        MailApp.sendEmail(email, subject, plain, html ? { htmlBody: html } : {});
        sheet.getRange(i + 1, batchCol + 1).setValue(batchKey);
        sent++;
      } catch (err) {
        failed++;
      }
    }
    const remaining = eligible - sent - failed;
    SpreadsheetApp.flush();
    appendLog_("newsletter", "-", "",
      subject.slice(0, 80) + " · " + sent + " sent" +
      (failed ? " · " + failed + " failed" : "") +
      (remaining ? " · " + remaining + " left (quota)" : ""));
    return out({ ok: true, total: eligible, sent, failed, remaining });
  } finally {
    lock.releaseLock();
  }
}

// ---------- read endpoints ----------

// GET /exec?token=…&kind=log&n=300 | kind=receipt&no=PS-0001 | kind=subscribers | kind=receipts
function doGet(e) {
  const out = (o) =>
    ContentService.createTextOutput(JSON.stringify(o)).setMimeType(
      ContentService.MimeType.JSON
    );
  try {
    const p = (e && e.parameter) || {};
    const token = PropertiesService.getScriptProperties().getProperty(
      "STOCK_TOKEN"
    );
    if (!token || p.token !== token)
      return out({ ok: false, error: "unauthorized" });
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const kind = String(p.kind || "");
    if (kind === "log") {
      const n = Math.min(5000, parseInt(p.n || "300", 10) || 300);
      const day = String(p.day || "");
      const from = String(p.from || "");
      const to = String(p.to || "");
      // Filter by day/range BEFORE the row cap so older events don't fall
      // off the tail of the log.
      let rows = sheetRows_(ss, "LOG");
      if (day) rows = rows.filter((r) => String(r.ts).indexOf(day) === 0);
      else if (from || to)
        rows = rows.filter((r) => {
          const d = String(r.ts).slice(0, 10);
          return (!from || d >= from) && (!to || d <= to);
        });
      return out({ ok: true, rows: rows.slice(-n) });
    }
    if (kind === "receipt") {
      const no = String(p.no || "").trim();
      const k = String(p.k || "").trim();
      if (!no || !k) return out({ ok: false, error: "no and k required" });
      const row = sheetRows_(ss, "RECEIPTS").find(
        (r) => r.no === no && r.key === k
      );
      if (!row) return out({ ok: false, error: "not found" });
      delete row.key;
      return out({ ok: true, receipt: row });
    }
    if (kind === "subscribers") {
      const rows = sheetRows_(ss, "SUBSCRIBERS").map((r) => ({
        ts: r.ts,
        email: r.email,
        status: r.status || "",
      }));
      return out({ ok: true, subscribers: rows });
    }
    if (kind === "receipts") {
      // All receipts for admin analytics — key stripped so the
      // unguessable share links are never exposed by this read.
      const rows = sheetRows_(ss, "RECEIPTS").map((r) => {
        const copy = Object.assign({}, r);
        delete copy.key;
        return copy;
      });
      return out({ ok: true, receipts: rows });
    }
    if (kind === "compliance") {
      ensureComplianceSheets_(ss);
      return out({
        ok: true,
        register: sheetRows_(ss, "RECEIPT_REGISTER"),
        exceptions: sheetRows_(ss, "RECEIPT_EXCEPTIONS"),
        periods: sheetRows_(ss, "FILING_PERIODS"),
        evidence: sheetRows_(ss, "FILING_EVIDENCE"),
        reconciliations: sheetRows_(ss, "DAILY_RECONCILIATIONS"),
        saleEvidence: sheetRows_(ss, "SALE_EVIDENCE"),
      });
    }
    if (kind === "pettyCash") {
      ensurePettyCashSheets_(ss);
      return out({
        ok: true,
        entries: sheetRows_(ss, "PETTY_CASH"),
        reconciliations: sheetRows_(ss, "PETTY_CASH_RECONCILIATIONS"),
      });
    }
    if (kind === "leads") {
      // Order taps (interest) never followed by a sale of the same
      // model+size — unfilled demand worth a follow-up or a restock.
      const rows = sheetRows_(ss, "LOG");
      // Pair each undo with the write it reversed (same model+size,
      // mirror a→b note) and drop both — an undone sale must not keep
      // hiding the taps it once filled. Same pairing as the admin UI.
      const dead = new Array(rows.length).fill(false);
      for (let i = rows.length - 1; i >= 0; i--) {
        const u = rows[i];
        if (dead[i]) continue;
        if (u.action === "unvoid") {
          const match = /^unvoid (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.note || ""));
          if (!match) continue;
          const voidNote = "void " + match[1] + " " + match[3];
          for (let j = i - 1; j >= 0; j--) {
            const v = rows[j];
            if (dead[j] || v.action !== "void" || v.model !== u.model ||
                String(v.size) !== String(u.size) ||
                (String(v.note) !== voidNote && String(v.note) !== `void ${match[1]} ${match[2]} ${match[3]}`)) continue;
            for (let k = j - 1; k >= 0; k--) {
              const o = rows[k];
              if (dead[k] || o.action !== match[1]) continue;
              if (o.model === u.model && String(o.size) === String(u.size) &&
                  String(o.note) === match[3] && (!match[2] || String(o.ts) === match[2])) {
                dead[j] = true;
                dead[i] = true;
                break;
              }
            }
            break;
          }
          continue;
        }
        if (u.action === "void") {
          const match = /^void (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.note || ""));
          if (!match) continue;
          for (let j = i - 1; j >= 0; j--) {
            const o = rows[j];
            if (dead[j] || o.action !== match[1]) continue;
            if (o.model === u.model && String(o.size) === String(u.size) &&
                String(o.note) === match[3] && (!match[2] || String(o.ts) === match[2])) {
              dead[j] = true;
              dead[i] = true;
              break;
            }
          }
          continue;
        }
        if (u.action !== "undo") continue;
        const m = String(u.note || "").split("→").map((x) => parseInt(x, 10));
        if (m.length !== 2 || m.some((x) => isNaN(x))) continue;
        const kind = String(u.note || "").includes("· remove")
          ? "remove"
          : m[1] > m[0]
            ? "sold"
            : "restock";
        const mirror = m[1] + "→" + m[0];
        for (let j = i - 1; j >= 0; j--) {
          const o = rows[j];
          if (dead[j] || o.action !== kind) continue;
          if (o.model === u.model && String(o.size) === String(u.size) && String(o.note) === mirror) {
            dead[j] = true;
            dead[i] = true;
            break;
          }
        }
      }
      const lastSold = {};
      rows.forEach((r, i) => {
        const key = r.model + "|" + r.size;
        if (!dead[i] && r.action === "sold" && (!lastSold[key] || String(r.ts) > String(lastSold[key])))
          lastSold[key] = r.ts;
      });
      const leads = {};
      const followups = {};
      rows.forEach((r, i) => {
        if (!dead[i] && r.action === "lead_followup") {
          const key = r.model + "|" + r.size;
          const status = /(?:^|;\s*)status=([a-z]+)/i.exec(String(r.note || ""));
          if (status) {
            if (!followups[key]) followups[key] = { status: "open", ts: "", history: [] };
            followups[key].history.push({ type: "followup", ts: r.ts, status: status[1].toLowerCase() });
            if (String(r.ts) >= String(followups[key].ts)) {
              followups[key].status = status[1].toLowerCase();
              followups[key].ts = r.ts;
            }
          }
          return;
        }
        if (dead[i] || r.action !== "interest") return;
        const key = r.model + "|" + r.size;
        // A sale AFTER the tap counts it as filled — a tap newer than
        // the last sale is still open demand.
        if (lastSold[key] && String(r.ts) <= String(lastSold[key])) return;
        // Contact rides in the note as `· for NAME · tel PHONE` when the
        // client consented at checkout — the newest tap wins. Rows arrive in
        // write order, so >= keeps the later row when two taps share a second.
        if (!leads[key]) leads[key] = { model: r.model, size: r.size, taps: 0, lastTs: "", who: "", phone: "", status: "open", followupTs: "", history: [] };
        leads[key].taps++;
        leads[key].history.push({ type: "interest", ts: r.ts, consented: / · for [^·]+ · tel [^·]+/.test(String(r.note || "")) });
        if (String(r.ts) >= String(leads[key].lastTs)) {
          leads[key].lastTs = r.ts;
          const who = / · for ([^·]+?) · tel ([^·]+?)\s*(?:·|$)/.exec(String(r.note || ""));
          leads[key].who = who ? who[1].trim() : "";
          leads[key].phone = who ? who[2].trim() : "";
        }
      });
      Object.keys(leads).forEach((key) => {
        if (followups[key]) {
          leads[key].status = followups[key].status;
          leads[key].followupTs = followups[key].ts;
          leads[key].history = leads[key].history.concat(followups[key].history);
        }
        leads[key].history.sort((a, b) => String(a.ts).localeCompare(String(b.ts)));
        leads[key].history = leads[key].history.slice(-12);
      });
      return out({ ok: true, leads: Object.values(leads) });
    }
    if (kind === "reportSettings") {
      return out({
        ok: true,
        reportEmails: reportEmail_(),
        dailyEnabled: digestTriggerEnabled_("dailyDigest"),
      });
    }
    if (kind === "complianceCalendar") {
      ensureComplianceSheets_(ss);
      ensureRecurringCalendar_(ss);
      return out({ ok: true, entries: sheetRows_(ss, "COMPLIANCE_CALENDAR") });
    }
    if (kind === "marketBrief") {
      ensureMarketBriefSheet_(ss);
      return out({ ok: true, entries: sheetRows_(ss, "MARKET_BRIEF") });
    }
    if (kind === "marketBriefSummary") {
      return out({ ok: true, summary: marketBriefSummary_(ss, 30) });
    }
    if (kind === "marketBriefSettings") {
      const props = PropertiesService.getScriptProperties();
      return out({
        ok: true,
        enabled: props.getProperty("MARKET_BRIEF_ENABLED") === "true",
        configured: Boolean(props.getProperty("MONID_API_KEY")),
        topics: marketBriefTopics_(),
      });
    }
    return out({ ok: false, error: "unknown kind" });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

// ---------- scheduled jobs (install as time-driven triggers) ----------

// Emails today's sales + interest summary. Daily trigger, e.g. 21:00.
function dailyDigest() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = Session.getScriptTimeZone();
  const today = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const rows = sheetRows_(ss, "LOG").filter((r) =>
    String(r.ts).indexOf(today) === 0
  );
  const sales = rows.filter((r) => r.action === "sold");
  const interest = rows.filter((r) => r.action === "interest");
  const restock = rows.filter((r) => r.action === "restock");
  const followups = rows.filter((r) => r.action === "lead_followup");
  const receipts = sheetRows_(ss, "RECEIPTS").filter((r) =>
    String(r.date).indexOf(today) === 0
  );
  const perModel = {};
  sales.forEach((r) => {
    perModel[r.model] = (perModel[r.model] || 0) + 1;
  });
  const lines = Object.keys(perModel)
    .sort()
    .map((m) => "  " + m + "  ×  " + perModel[m]);
  const revenue = receipts.reduce(
    (sum, r) => sum + (parseInt(String(r.amount), 10) || 0),
    0
  );
  const pettyCash = pettyCashDigest_(ss, today, today);
  const compliance = complianceCalendarDigest_(ss, today, 30);
  const marketBrief = marketBriefDigest_(ss, today, 30);
  const marketInsights = marketBriefInsightsDigest_(ss, today, 30);
  const text =
    "Petal Steps — " +
    today +
    "\n\nPairs marked sold: " +
    sales.length +
    (lines.length ? "\n" + lines.join("\n") : "\n  (none)") +
    "\n\nReceipts issued: " +
    receipts.length +
    " (K" +
    revenue.toLocaleString() +
    ")" +
    "\nInterest taps on WhatsApp order: " +
    interest.length +
    "\nRestocks: " +
    restock.length +
    "\nFollow-up updates: " +
    followups.length +
    (followups.length
      ? "\n" + followups.slice(-5).map((r) => "  " + r.model + " EU " + r.size + " — " + ((/(?:^|;\s*)status=([a-z]+)/i.exec(String(r.note || "")) || [])[1] || "updated")).join("\n")
      : "") +
    "\n\n" + pettyCash +
    "\n\n" + compliance +
    "\n\n" + marketBrief +
    "\n\n" + marketInsights +
    "\n\n— Petal Steps shop";
  MailApp.sendEmail(
    reportEmail_(),
    "Petal Steps — daily sales " + today,
    text
  );
}

// Weekly rollup, triggered Sunday evening: last-7-days sales, estimated
// revenue (from the `· K<price>` stamp on sale notes), taps and receipts.
function weeklyDigest() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = Session.getScriptTimeZone();
  const start = new Date(Date.now() - 6 * 864e5);
  const fromDay = Utilities.formatDate(start, tz, "yyyy-MM-dd");
  const toDay = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  sendRollup_(ss, fromDay, toDay, "weekly sales " + fromDay + " → " + toDay);
}

// Monthly rollup, triggered on the 1st: the full previous calendar month.
function monthlyDigest() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = Session.getScriptTimeZone();
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const ym = Utilities.formatDate(prev, tz, "yyyy-MM");
  sendRollup_(ss, ym + "-01", ym + "-31", "monthly sales " + ym);
}

function sendRollup_(ss, fromDay, toDay, subject) {
  const log = sheetRows_(ss, "LOG");
  // Pair each undo with the write it reversed (same model+size, mirror
  // a→b note — compare only the segment before the `· K<price>` stamp)
  // and drop both, exactly like the admin UI's netLogRows. Pairing runs
  // over the WHOLE log so an undo inside the window can cancel a sale
  // from before it.
  const dead = new Array(log.length).fill(false);
  for (let i = log.length - 1; i >= 0; i--) {
    const u = log[i];
    if (dead[i]) continue;
    if (u.action === "unvoid") {
      const match = /^unvoid (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.note || ""));
      if (!match) continue;
      const voidNote = "void " + match[1] + " " + match[3];
      for (let j = i - 1; j >= 0; j--) {
        const v = log[j];
        if (dead[j] || v.action !== "void" || v.model !== u.model ||
            String(v.size) !== String(u.size) ||
            (String(v.note) !== voidNote && String(v.note) !== `void ${match[1]} ${match[2]} ${match[3]}`)) continue;
        for (let k = j - 1; k >= 0; k--) {
          const o = log[k];
          if (dead[k] || o.action !== match[1]) continue;
          if (o.model === u.model && String(o.size) === String(u.size) &&
              String(o.note) === match[3] && (!match[2] || String(o.ts) === match[2])) {
            dead[j] = true;
            dead[i] = true;
            break;
          }
        }
        break;
      }
      continue;
    }
    if (u.action === "void") {
      const match = /^void (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.note || ""));
      if (!match) continue;
      for (let j = i - 1; j >= 0; j--) {
        const o = log[j];
        if (dead[j] || o.action !== match[1]) continue;
        if (o.model === u.model && String(o.size) === String(u.size) &&
            String(o.note) === match[3] && (!match[2] || String(o.ts) === match[2])) {
          dead[j] = true;
          dead[i] = true;
          break;
        }
      }
      continue;
    }
    if (u.action !== "undo") continue;
    const m = String(u.note || "").split("→").map((x) => parseInt(x, 10));
    if (m.length !== 2 || m.some((x) => isNaN(x))) continue;
    const kind = String(u.note || "").includes("· remove")
      ? "remove"
      : m[1] > m[0]
        ? "sold"
        : "restock";
    const mirror = m[1] + "→" + m[0];
    for (let j = i - 1; j >= 0; j--) {
      const o = log[j];
      if (dead[j] || o.action !== kind) continue;
      if (
        o.model === u.model &&
        String(o.size) === String(u.size) &&
        String(o.note || "").split(" · ")[0] === mirror
      ) {
        dead[j] = true;
        dead[i] = true;
        break;
      }
    }
  }
  const inRange = (r) => {
    const d = String(r.ts).slice(0, 10);
    return d >= fromDay && d <= toDay;
  };
  const rawRange = log.filter(inRange);
  const rows = log.filter((r, i) => !dead[i] && inRange(r));
  const sales = rows.filter((r) => r.action === "sold");
  const interest = rows.filter((r) => r.action === "interest");
  const undos = rawRange.filter((r) => r.action === "undo");
  const receipts = sheetRows_(ss, "RECEIPTS").filter((r) => {
    const d = String(r.date).slice(0, 10);
    return d >= fromDay && d <= toDay;
  });
  const prices = priceByModel_(ss);
  const perModel = {};
  const revPerModel = {};
  let revenue = 0;
  sales.forEach((r) => {
    perModel[r.model] = (perModel[r.model] || 0) + 1;
    const m = /·\s*K(\d+(?:\.\d+)?)/.exec(String(r.note || ""));
    // Unstamped rows (logged before the price stamp existed) fall back to
    // the model's current list price, same as the admin dashboards.
    const rev = m ? parseFloat(m[1]) : prices[r.model] || 0;
    revenue += rev;
    revPerModel[r.model] = (revPerModel[r.model] || 0) + rev;
  });
  const lines = Object.keys(perModel)
    .sort((a, b) => perModel[b] - perModel[a])
    .map(
      (m) =>
        "  " + m + "  ×  " + perModel[m] +
        (revPerModel[m] ? "  ·  K" + revPerModel[m].toLocaleString() : "")
    );
  const receiptsTotal = receipts.reduce(
    (s, r) => s + (parseInt(String(r.amount), 10) || 0),
    0
  );
  const pettyCash = pettyCashDigest_(ss, fromDay, toDay);
  const compliance = complianceCalendarDigest_(ss, toDay, 30);
  const marketBrief = marketBriefDigest_(ss, toDay, 30);
  const marketInsights = marketBriefInsightsDigest_(ss, toDay, 30);
  const analyticsBrief = analyticsReviewDigest_(rows, sales, interest, receipts, revenue);
  const text =
    "Petal Steps — " + fromDay + " to " + toDay +
    "\n\nPairs marked sold: " + sales.length +
    " (undos logged: " + undos.length + ")" +
    (lines.length ? "\n" + lines.join("\n") : "\n  (none)") +
    "\n\nEst. revenue from sale stamps: K" + revenue.toLocaleString() +
    "\nReceipts issued: " + receipts.length + " (K" + receiptsTotal.toLocaleString() + ")" +
    "\nInterest taps on WhatsApp order: " + interest.length +
    "\n\n" + pettyCash +
    "\n\n" + compliance +
    "\n\n" + marketBrief +
    "\n\n" + marketInsights +
    "\n\n" + analyticsBrief +
    "\n\n— Petal Steps shop";
  MailApp.sendEmail(reportEmail_(), "Petal Steps — " + subject, text);
}

function analyticsReviewDigest_(rows, sales, interest, receipts, revenue) {
  const models = {};
  sales.forEach((r) => {
    models[r.model] = (models[r.model] || 0) + 1;
  });
  const channels = {};
  interest.forEach((r) => {
    const match = /(?:^| · )via ([^·]+?)\s*(?:·|$)/i.exec(String(r.note || ""));
    const channel = match ? match[1].trim() : "Unspecified";
    channels[channel] = (channels[channel] || 0) + 1;
  });
  const top = (values) => Object.keys(values).sort((a, b) => values[b] - values[a])[0];
  const topModel = top(models);
  const topChannel = top(channels);
  const followups = rows.filter((r) => r.action === "lead_followup").length;
  const lines = [
    "Weekly analytics review",
    "  Net sales: " + sales.length + " pairs · estimated revenue K" + revenue.toLocaleString(),
    "  WhatsApp order taps: " + interest.length,
    "  Follow-up updates: " + followups,
    "  Receipts issued: " + receipts.length,
    topModel ? "  Top sold style: " + topModel + " × " + models[topModel] : "  Top sold style: (none)",
    topChannel ? "  Top referral channel: " + topChannel + " × " + channels[topChannel] : "  Top referral channel: (not recorded)",
  ];
  if (sales.length === 0 && interest.length > 0) {
    lines.push("  Review next: interest did not become a logged sale; check open leads.");
  }
  if (followups > 0) {
    lines.push("  Review next: confirm follow-up outcomes before changing stock or recording sales.");
  }
  return lines.join("\n");
}

function complianceCalendarDigest_(ss, fromDay, daysAhead) {
  ensureComplianceSheets_(ss);
  ensureRecurringCalendar_(ss);
  const entries = sheetRows_(ss, "COMPLIANCE_CALENDAR").filter((r) =>
    String(r.applies || "").toLowerCase() !== "no" &&
    String(r.status || "").toLowerCase() !== "not_applicable" &&
    String(r.status || "").toLowerCase() !== "filed"
  );
  const start = new Date(fromDay + "T00:00:00Z");
  const end = new Date(start.getTime() + daysAhead * 864e5);
  const lines = entries
    .map((r) => ({ r, due: new Date(String(r.due_date || "") + "T00:00:00Z") }))
    .filter((x) => !isNaN(x.due.getTime()) && x.due <= end)
    .sort((a, b) => a.due - b.due)
    .map((x) => {
      const due = String(x.r.due_date);
      const overdue = due < fromDay;
      return "  " + (overdue ? "OVERDUE — " : "") + x.r.obligation + " — due " + due +
        (x.r.owner ? " (" + x.r.owner + ")" : "");
    });
  return lines.length
    ? "Compliance calendar reminders (next " + daysAhead + " days)\n" + lines.join("\n")
    : "Compliance calendar reminders\n  None due or overdue in the next " + daysAhead + " days";
}

function ensureMarketBriefSheet_(ss) {
  getOrCreate_(ss, "MARKET_BRIEF", [
    "ID", "CHANNEL", "TOPIC", "SOURCE_URL", "TITLE", "INSIGHT",
    "CONTENT_ANGLE", "STATUS", "OBSERVED_DATE", "CREATED_TS", "UPDATED_TS"
  ]);
}

function upsertMarketBrief(body, out) {
  const fields = body.fields || {};
  const id = String(fields.id || "").trim();
  const channel = String(fields.channel || "").trim().toLowerCase();
  const topic = safe_(String(fields.topic || "")).trim();
  const sourceUrl = String(fields.sourceUrl || "").trim();
  const title = safe_(String(fields.title || "")).trim();
  const insight = safe_(String(fields.insight || "")).trim();
  const contentAngle = safe_(String(fields.contentAngle || "")).trim();
  const status = String(fields.status || "new").trim().toLowerCase();
  const observedDate = String(fields.observedDate || "").trim();
  if (!["reddit", "youtube", "tiktok", "other"].includes(channel) ||
      !topic || topic.length > 120 || !/^https?:\/\/\S+$/i.test(sourceUrl) ||
      !title || title.length > 180 || !insight || insight.length > 1000 ||
      contentAngle.length > 500 || !["new", "approved", "archived"].includes(status) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(observedDate) ||
      Utilities.formatDate(new Date(observedDate + "T00:00:00Z"), "UTC", "yyyy-MM-dd") !== observedDate) {
    return out({ ok: false, error: "invalid market brief entry" });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureMarketBriefSheet_(ss);
    const sheet = ss.getSheetByName("MARKET_BRIEF");
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const idCol = headers.indexOf("id");
    const now = new Date();
    const row = [
      id || id_(), channel, topic, sourceUrl, title, insight, contentAngle,
      status, observedDate, now, now
    ];
    let found = -1;
    if (id) for (let i = 1; i < data.length; i++)
      if (String(data[i][idCol]) === id) { found = i + 1; break; }
    if (found > 0) sheet.getRange(found, 1, 1, row.length).setValues([row]);
    else sheet.appendRow(row);
    return out({ ok: true, entry: {
      id: row[0], channel, topic, source_url: sourceUrl, title, insight,
      content_angle: contentAngle, status, observed_date: observedDate
    }});
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function refreshMarketBrief(body, out) {
  const result = runMarketBrief_(true);
  return out(result);
}

function updateMarketBriefSettings(body, out) {
  const fields = body.fields || {};
  const topics = Array.isArray(fields.topics) ? fields.topics : [];
  const clean = topics.map((s) => safe_(String(s || "")).trim()).filter(Boolean).slice(0, 10);
  if (!clean.length || clean.some((s) => s.length > 120))
    return out({ ok: false, error: "at least one valid market brief topic is required" });
  PropertiesService.getScriptProperties().setProperties({
    MARKET_BRIEF_TOPICS: clean.join("|"),
    MARKET_BRIEF_ENABLED: fields.enabled === true ? "true" : "false",
  });
  return out({ ok: true, enabled: fields.enabled === true, topics: clean });
}

function marketBriefRefresh() {
  if (PropertiesService.getScriptProperties().getProperty("MARKET_BRIEF_ENABLED") !== "true") return;
  runMarketBrief_(false);
}

function marketBriefTopics_() {
  const configured = PropertiesService.getScriptProperties().getProperty("MARKET_BRIEF_TOPICS");
  return (configured || [
    "Zambia women footwear Lusaka",
    "Zambia fashion trends wedding shoes",
    "comfortable affordable women shoes Zambia"
  ].join("|")).split("|").map((s) => s.trim()).filter(Boolean).slice(0, 10);
}

function runMarketBrief_(report) {
  const key = PropertiesService.getScriptProperties().getProperty("MONID_API_KEY");
  if (!key) return { ok: false, error: "MONID_API_KEY is not configured in Apps Script properties" };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureMarketBriefSheet_(ss);
  const sheet = ss.getSheetByName("MARKET_BRIEF");
  const existing = {};
  sheetRows_(ss, "MARKET_BRIEF").forEach((r) => {
    if (r.source_url) existing[String(r.source_url).trim()] = true;
  });
  const tz = Session.getScriptTimeZone();
  const today = Utilities.formatDate(new Date(), tz, "yyyy-MM-dd");
  const channels = [
    { name: "youtube", endpoint: "/free/youtube/search" },
    { name: "tiktok", endpoint: "/free/tiktok/search" },
    { name: "reddit", endpoint: "/free/reddit/search" },
    { name: "instagram", endpoint: "/free/search", domains: "instagram.com" },
    { name: "facebook", endpoint: "/free/search", domains: "facebook.com" },
  ];
  let calls = 0;
  let added = 0;
  const errors = [];
  marketBriefTopics_().forEach((topic) => channels.forEach((channel) => {
    try {
      const response = channel.domains
        ? monidRunQuery_(key, channel.endpoint, {
            query: topic + " Zambia fashion footwear",
            purpose: "Find public social-market signals relevant to a Zambia footwear retailer",
            include_domains: channel.domains, location: "ZM", language: "en", page: 0,
          })
        : monidRun_(key, channel.endpoint, { query: topic, limit: 5 });
      calls++;
      const items = Array.isArray(response) ? response :
        response && Array.isArray(response.items) ? response.items :
        response && Array.isArray(response.videos) ? response.videos :
        response && Array.isArray(response.posts) ? response.posts :
        response && Array.isArray(response.results) ? response.results : [];
      items.forEach((item) => {
        const sourceUrl = String(item.url || item.link || "").trim();
        const title = String(item.title || item.text || item.snippet || "").trim();
        if (!/^https?:\/\/\S+$/i.test(sourceUrl) || !title || existing[sourceUrl]) return;
        const insight = String(item.text || item.description || item.snippet || item.title || "").trim().slice(0, 1000);
        const author = item.channel && item.channel.name ? item.channel.name :
          item.author && (item.author.displayName || item.author.name) ? (item.author.displayName || item.author.name) :
          item.subreddit ? "r/" + item.subreddit : "";
        sheet.appendRow([
          id_(), channel.name, topic, sourceUrl, title.slice(0, 180),
          (author ? author + ": " : "") + insight, "", "new",
          String(item.postedAt || item.publishedAt || today).slice(0, 10),
          new Date(), new Date()
        ]);
        existing[sourceUrl] = true;
        added++;
      });
    } catch (err) {
      errors.push(channel.name + "/" + topic + ": " + String(err).slice(0, 160));
    }
  }));
  SpreadsheetApp.flush();
  return { ok: errors.length === 0, calls, added, errors };
}

function monidRun_(key, endpoint, body) {
  const response = UrlFetchApp.fetch("https://api.monid.ai/v1/run", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + key },
    payload: JSON.stringify({
      provider: "sft", endpoint,
      input: { body, queryParams: {}, pathParams: {} }
    }),
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  const data = JSON.parse(response.getContentText() || "{}");
  if (status < 200 || status >= 300 || data.status === "FAILED")
    throw new Error("Monid request failed (" + status + ")");
  return data.output || data;
}

function monidRunQuery_(key, endpoint, queryParams) {
  const response = UrlFetchApp.fetch("https://api.monid.ai/v1/run", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + key },
    payload: JSON.stringify({
      provider: "tinyfish", endpoint,
      input: { body: {}, queryParams, pathParams: {} }
    }),
    muteHttpExceptions: true,
  });
  const status = response.getResponseCode();
  const data = JSON.parse(response.getContentText() || "{}");
  if (status < 200 || status >= 300 || data.status === "FAILED")
    throw new Error("Monid search failed (" + status + ")");
  return data.output || data;
}

function marketBriefDigest_(ss, fromDay, daysAhead) {
  ensureMarketBriefSheet_(ss);
  const start = new Date(fromDay + "T00:00:00Z");
  const end = new Date(start.getTime() + daysAhead * 864e5);
  const entries = sheetRows_(ss, "MARKET_BRIEF")
    .filter((r) => ["new", "approved"].includes(String(r.status).toLowerCase()))
    .map((r) => ({ r, observed: new Date(String(r.observed_date || "") + "T00:00:00Z") }))
    .filter((x) => !isNaN(x.observed.getTime()) && x.observed >= start && x.observed <= end)
    .sort((a, b) => b.observed - a.observed)
    .slice(0, 8);
  if (!entries.length) return "Market brief\n  No recent public-content findings";
  return "Market brief (public research; human review required)\n" + entries.map((x) =>
    "  [" + String(x.r.channel).toUpperCase() + "] " + x.r.title +
    " — " + x.r.insight +
    (x.r.content_angle ? "\n    Angle: " + x.r.content_angle : "") +
    "\n    Source: " + x.r.source_url +
    (String(x.r.status).toLowerCase() === "new" ? "\n    Status: NEW — review before use" : "")
  ).join("\n");
}

function marketBriefSummary_(ss, days) {
  ensureMarketBriefSheet_(ss);
  const start = new Date(Date.now() - days * 864e5);
  const rows = sheetRows_(ss, "MARKET_BRIEF").filter((r) => {
    const date = new Date(String(r.observed_date || "") + "T00:00:00Z");
    return ["new", "approved"].includes(String(r.status).toLowerCase()) &&
      !isNaN(date.getTime()) && date >= start;
  });
  const countBy = (field) => {
    const counts = {};
    rows.forEach((r) => {
      const value = String(r[field] || "other").trim() || "other";
      counts[value] = (counts[value] || 0) + 1;
    });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])
      .map((name) => ({ name, count: counts[name] }));
  };
  const localPattern = /\b(zambia|zambian|lusaka|kamwala|kitwe|ndola|copperbelt|livingstone|chipata|kabwe)\b/i;
  const local = rows.filter((r) => localPattern.test(
    [r.topic, r.title, r.insight, r.content_angle].join(" ")
  )).length;
  const highlights = rows
    .sort((a, b) => String(b.observed_date).localeCompare(String(a.observed_date)))
    .slice(0, 5)
    .map((r) => ({
      title: String(r.title || ""),
      channel: String(r.channel || ""),
      insight: String(r.insight || "").slice(0, 300),
      angle: String(r.content_angle || ""),
      source_url: String(r.source_url || ""),
      status: String(r.status || ""),
    }));
  return {
    days, total: rows.length,
    newCount: rows.filter((r) => String(r.status).toLowerCase() === "new").length,
    approvedCount: rows.filter((r) => String(r.status).toLowerCase() === "approved").length,
    localSignals: local, channels: countBy("channel"), topics: countBy("topic"),
    highlights,
  };
}

function marketBriefInsightsDigest_(ss, fromDay, daysAhead) {
  const summary = marketBriefSummary_(ss, daysAhead);
  if (!summary.total) return "Market insight summary\n  No reviewed public findings in the last " + daysAhead + " days";
  const channels = summary.channels.map((x) => x.name + " " + x.count).join(", ");
  const topics = summary.topics.slice(0, 3).map((x) => x.name + " (" + x.count + ")").join("; ");
  const highlights = summary.highlights.slice(0, 3).map((x) =>
    "  • " + x.title + " [" + x.channel + "]" +
    (x.angle ? " — angle: " + x.angle : "")
  ).join("\n");
  return "Market insight summary (last " + daysAhead + " days)\n" +
    "  " + summary.total + " findings; " + summary.newCount + " new; " +
    summary.approvedCount + " approved; " + summary.localSignals +
    " mention Zambia/Lusaka-area signals\n" +
    "  Channels: " + channels + "\n" +
    "  Leading topics: " + (topics || "none") +
    (highlights ? "\n  Highlights:\n" + highlights : "");
}

function pettyCashDigest_(ss, fromDay, toDay) {
  ensurePettyCashSheets_(ss);
  const rows = sheetRows_(ss, "PETTY_CASH");
  const inRange = (value) => {
    const date = String(value || "").slice(0, 10);
    return date >= fromDay && date <= toDay;
  };
  const paid = rows.filter((r) =>
    ["paid", "reconciled"].includes(String(r.status)) &&
    inRange(r.paid_ts || r.date)
  );
  const pending = rows.filter((r) =>
    ["submitted", "approved"].includes(String(r.status)) && inRange(r.date)
  );
  const sum = (items, type) => items
    .filter((r) => String(r.type) === type)
    .reduce((total, r) => total + (Number(r.amount) || 0), 0);
  const total = (items) => items.reduce((total, r) => total + (Number(r.amount) || 0), 0);
  const byCategory = {};
  paid.filter((r) => String(r.type) === "expense").forEach((r) => {
    const category = String(r.category || "Uncategorised");
    byCategory[category] = (byCategory[category] || 0) + (Number(r.amount) || 0);
  });
  const categoryLines = Object.keys(byCategory).sort().map(
    (category) => "  " + category + " K" + byCategory[category].toLocaleString()
  );
  const adjustments = sum(paid, "adjustment");
  return [
    "Petty cash (paid/reconciled): " + paid.length + " entries, net K" +
      (sum(paid, "top_up") + sum(paid, "return") - sum(paid, "expense")).toLocaleString(),
    "  Expenses K" + sum(paid, "expense").toLocaleString() +
      " · top-ups K" + sum(paid, "top_up").toLocaleString() +
      " · returns K" + sum(paid, "return").toLocaleString(),
    "  Expenses by category:" + (categoryLines.length ? "\n" + categoryLines.join("\n") : " (none)"),
    "  Adjustments excluded from cash net: K" + adjustments.toLocaleString(),
    "Petty cash pending: " + pending.length + " entries, K" + total(pending).toLocaleString(),
  ].join("\n");
}

// model → current PRICE, read off the products sheet (first sheet) with
// the same header resolution the write path uses. Backs the rollup
// fallback for sale rows that predate the `· K<price>` note stamp.
function priceByModel_(ss) {
  const map = {};
  try {
    const data = ss.getSheets()[0].getDataRange().getValues();
    const headers = data[0].map((h) =>
      String(h).trim().toLowerCase().replace(/\s+/g, "_")
    );
    const modelCol =
      headers.indexOf("model") >= 0
        ? headers.indexOf("model")
        : headers.indexOf("sku");
    const priceCol = headers.indexOf("price");
    if (modelCol < 0 || priceCol < 0) return map;
    for (let i = 1; i < data.length; i++) {
      const m = String(data[i][modelCol]).trim();
      if (!m || map[m]) continue;
      const p = parseFloat(
        String(data[i][priceCol] || "").replace(/[^0-9.]/g, "")
      );
      if (p > 0) map[m] = p;
    }
  } catch (e) {
    /* revenue fallback just reports K0 if the sheet can't be read */
  }
  return map;
}

// Emails every tab as CSV attachments. Daily or weekly trigger.
function backupSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const date = Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    "yyyy-MM-dd"
  );
  const attachments = ss.getSheets().map((sh) => {
    const csv = sh
      .getDataRange()
      .getValues()
      .map((row) => row.map(csvCell_).join(","))
      .join("\n");
    return Utilities.newBlob(
      csv,
      "text/csv",
      ss.getName() + "-" + sh.getName() + "-" + date + ".csv"
    );
  });
  MailApp.sendEmail(
    reportEmail_(),
    "Petal Steps — sheet backup " + date,
    "CSV export of every tab is attached. To restore, re-import the CSV(s) into the sheet.",
    { attachments: attachments }
  );
}

function reportEmail_() {
  return (
    reportEmails_() ||
    Session.getActiveUser().getEmail()
  );
}

function reportEmails_() {
  return String(
    PropertiesService.getScriptProperties().getProperty("REPORT_EMAILS") ||
      PropertiesService.getScriptProperties().getProperty("REPORT_EMAIL") ||
      ""
  )
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean)
    .join(",");
}

function digestTriggerEnabled_(handler) {
  return ScriptApp.getProjectTriggers().some(
    (trigger) => trigger.getHandlerFunction() === handler
  );
}

function updateDigestSettings(body, out) {
  const fields = body.fields || {};
  const emails = String(fields.emails || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (
    !emails.length ||
    emails.some((email) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
  )
    return out({ ok: false, error: "enter one or more valid email addresses" });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const dailyEnabled = fields.dailyEnabled !== false;
    const props = PropertiesService.getScriptProperties();
    props.setProperty("REPORT_EMAILS", emails.join(","));
    const triggers = ScriptApp.getProjectTriggers();
    triggers.forEach((trigger) => {
      if (trigger.getHandlerFunction() === "dailyDigest")
        ScriptApp.deleteTrigger(trigger);
    });
    if (dailyEnabled) {
      ScriptApp.newTrigger("dailyDigest")
        .timeBased()
        .everyDays(1)
        .atHour(21)
        .create();
    }
    return out({ ok: true, reportEmails: emails.join(","), dailyEnabled });
  } finally {
    lock.releaseLock();
  }
}

function upsertComplianceCalendar(body, out) {
  const fields = body.fields || {};
  const id = String(fields.id || "").trim();
  const obligation = String(fields.obligation || "").trim();
  const authority = String(fields.authority || "").trim();
  const frequency = String(fields.frequency || "").trim();
  const dueDate = String(fields.dueDate || "").trim();
  const applies = fields.applies !== false;
  const owner = String(fields.owner || "").trim();
  const status = String(fields.status || "open").trim().toLowerCase();
  const notes = safe_(String(fields.notes || "")).slice(0, 500);
  const evidenceUrl = String(fields.evidenceUrl || "").trim();
  if (!obligation || obligation.length > 100 || authority.length > 80 ||
      !["monthly", "quarterly", "annual", "once-off"].includes(frequency) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ||
      isNaN(new Date(dueDate + "T00:00:00Z").getTime()) ||
      Utilities.formatDate(new Date(dueDate + "T00:00:00Z"), "UTC", "yyyy-MM-dd") !== dueDate ||
      !["open", "filed", "not_applicable"].includes(status) ||
      owner.length > 80 || !/^$|https?:\/\/\S+$/i.test(evidenceUrl)) {
    return out({ ok: false, error: "invalid compliance calendar entry" });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return out({ ok: false, error: "busy" });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureComplianceSheets_(ss);
    const sheet = ss.getSheetByName("COMPLIANCE_CALENDAR");
    const data = sheet.getDataRange().getValues();
    const headers = data[0].map((h) => String(h).trim().toLowerCase());
    const idCol = headers.indexOf("id");
    const now = new Date();
    const row = [
      id || id_(), obligation, authority, frequency, dueDate, applies ? "yes" : "no",
      owner, status, notes, evidenceUrl, now, now
    ];
    let found = -1;
    if (id) for (let i = 1; i < data.length; i++)
      if (String(data[i][idCol]) === id) { found = i + 1; break; }
    if (found > 0) {
      sheet.getRange(found, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }
    ensureRecurringCalendar_(ss);
    return out({ ok: true, entry: { id: row[0], obligation, authority, frequency, due_date: dueDate, applies: applies ? "yes" : "no", owner, status, notes, evidence_url: evidenceUrl } });
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function ensureRecurringCalendar_(ss) {
  const sheet = ss.getSheetByName("COMPLIANCE_CALENDAR");
  if (!sheet) return;
  const rows = sheetRows_(ss, "COMPLIANCE_CALENDAR");
  const today = new Date();
  const key = (obligation, due) => String(obligation).trim().toLowerCase() + "|" + due;
  const existing = {};
  rows.forEach((r) => {
    if (r.obligation && r.due_date) existing[key(r.obligation, String(r.due_date).slice(0, 10))] = true;
  });
  const nextDate = (value, frequency) => {
    const d = new Date(String(value).slice(0, 10) + "T00:00:00Z");
    if (isNaN(d.getTime())) return null;
    if (frequency === "monthly") d.setUTCMonth(d.getUTCMonth() + 1);
    else if (frequency === "quarterly") d.setUTCMonth(d.getUTCMonth() + 3);
    else if (frequency === "annual") d.setUTCFullYear(d.getUTCFullYear() + 1);
    else return null;
    return d;
  };
  rows.forEach((r) => {
    if (String(r.status).toLowerCase() !== "filed" ||
        String(r.applies).toLowerCase() === "no" ||
        !["monthly", "quarterly", "annual"].includes(String(r.frequency).toLowerCase())) return;
    let due = nextDate(r.due_date, String(r.frequency).toLowerCase());
    while (due && due <= today) {
      const dueText = Utilities.formatDate(due, "UTC", "yyyy-MM-dd");
      if (!existing[key(r.obligation, dueText)]) {
        sheet.appendRow([
          id_(), r.obligation, r.authority, r.frequency, dueText, r.applies,
          r.owner, "open", r.notes || "", "", new Date(), new Date()
        ]);
        existing[key(r.obligation, dueText)] = true;
      }
      due = nextDate(dueText, String(r.frequency).toLowerCase());
    }
    if (due) {
      const dueText = Utilities.formatDate(due, "UTC", "yyyy-MM-dd");
      if (!existing[key(r.obligation, dueText)]) {
        sheet.appendRow([
          id_(), r.obligation, r.authority, r.frequency, dueText, r.applies,
          r.owner, "open", r.notes || "", "", new Date(), new Date()
        ]);
        existing[key(r.obligation, dueText)] = true;
      }
    }
  });
}

function sendDigestTest(body, out) {
  const recipients = reportEmails_();
  if (!recipients) return out({ ok: false, error: "configure digest recipients first" });
  const now = new Date();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
  const marketBrief = marketBriefDigest_(ss, today, 30);
  const analyticsCheck = analyticsTestDigest_(ss, today);
  MailApp.sendEmail(
    recipients,
    "Petal Steps — digest test",
    "This confirms that Petal Steps digest emails are configured correctly.\n\nSent: " +
      now.toISOString() + "\n\n" + complianceCalendarDigest_(ss, today, 30) +
      "\n\n" + marketBrief + "\n\n" + marketBriefInsightsDigest_(ss, today, 30) +
      "\n\n" + analyticsCheck
  );
  return out({ ok: true, reportEmails: recipients });
}

function analyticsTestDigest_(ss, today) {
  const start = new Date(today + "T00:00:00Z");
  start.setUTCDate(start.getUTCDate() - 6);
  const fromDay = Utilities.formatDate(start, Session.getScriptTimeZone(), "yyyy-MM-dd");
  const rows = sheetRows_(ss, "LOG").filter((r) => {
    const day = String(r.ts || "").slice(0, 10);
    return day >= fromDay && day <= today;
  });
  const receipts = sheetRows_(ss, "RECEIPTS").filter((r) => {
    const day = String(r.date || "").slice(0, 10);
    return day >= fromDay && day <= today;
  });
  const count = (action) => rows.filter((r) => r.action === action).length;
  return [
    "Analytics delivery check (last 7 days)",
    "  Raw sales events: " + count("sold"),
    "  WhatsApp order taps: " + count("interest"),
    "  Restock events: " + count("restock"),
    "  Follow-up updates: " + count("lead_followup"),
    "  Receipts available: " + receipts.length,
    "  Scheduled weekly emails include the full netted analytics review.",
  ].join("\n");
}

// Run ONCE from the editor (Run ▶): creates the scheduled jobs. Safe to
// rerun — existing triggers for these functions are replaced, so nothing
// double-fires. First run asks for the Gmail/Calendar-style authorizations
// MailApp needs; approve once.
function installTriggers() {
  const handlers = ["dailyDigest", "weeklyDigest", "monthlyDigest", "backupSheet", "marketBriefRefresh"];
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (handlers.indexOf(t.getHandlerFunction()) >= 0)
      ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyDigest")
    .timeBased()
    .everyDays(1)
    .atHour(21)
    .create();
  ScriptApp.newTrigger("weeklyDigest")
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(20)
    .create();
  ScriptApp.newTrigger("monthlyDigest")
    .timeBased()
    .onMonthDay(1)
    .atHour(8)
    .create();
  ScriptApp.newTrigger("marketBriefRefresh")
    .timeBased()
    .everyDays(1)
    .atHour(6)
    .create();
  ScriptApp.newTrigger("backupSheet")
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.SUNDAY)
    .atHour(6)
    .create();
}

function csvCell_(v) {
  const s =
    v instanceof Date
      ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss")
      : String(v);
  // Formula-leading values must survive re-import as literals, not become
  // executable formulas in whatever sheet the backup is restored into.
  const escaped = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(escaped) ? '"' + escaped.replace(/"/g, '""') + '"' : escaped;
}
