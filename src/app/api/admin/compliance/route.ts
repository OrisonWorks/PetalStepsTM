import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { auditWrite } from "@/lib/audit";
import { dateInPeriod, dateNotFuture, isoDate, money, period, periodNotFuture, text, validHttpUrl } from "@/lib/validation";

async function auth() {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) return null;
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  return url && token ? { url, token } : null;
}

export async function GET() {
  const config = await auth();
  if (!config) return NextResponse.json({ ok: false, error: "Unauthorized or not configured" }, { status: 401 });
  try {
    const res = await fetch(
      `${config.url}?token=${encodeURIComponent(config.token)}&kind=compliance`,
      { cache: "no-store" }
    );
    const data = await res.json().catch(() => ({}));
    if (data.error === "unknown kind") {
      return NextResponse.json(
        {
          ok: false,
          error: "The Apps Script writer is outdated. Deploy the latest stock_writer.gs as a new version.",
        },
        { status: 502 }
      );
    }
    return NextResponse.json(data, { status: data.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}

export async function POST(req: Request) {
  const config = await auth();
  if (!config) return NextResponse.json({ ok: false, error: "Unauthorized or not configured" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").trim();
  const allowed = new Set(["registerReceipt", "updateReceiptEvidence", "syncReceiptRegister", "recordReceiptException", "resolveReceiptException", "closeFilingPeriod", "addFilingEvidence", "recordDailyReconciliation", "linkSaleReceipt"]);
  if (!allowed.has(action)) return NextResponse.json({ ok: false, error: "Unsupported compliance action" }, { status: 400 });
  const fields = body.fields && typeof body.fields === "object" ? body.fields : {};
  const date = isoDate(fields.issueDate ?? fields.date);
  const selectedPeriod = period(fields.period);
  if (["recordReceiptException", "closeFilingPeriod", "addFilingEvidence"].includes(action) &&
      (!selectedPeriod || !periodNotFuture(selectedPeriod))) {
    return NextResponse.json({ ok: false, error: "period must be valid and cannot be in the future" }, { status: 400 });
  }
  if (["registerReceipt", "recordDailyReconciliation"].includes(action)) {
    if (!date || !dateNotFuture(date)) return NextResponse.json({ ok: false, error: "date must be a real date and cannot be in the future" }, { status: 400 });
    if (!selectedPeriod || !dateInPeriod(date, selectedPeriod)) return NextResponse.json({ ok: false, error: "date must belong to the selected period" }, { status: 400 });
  }
  if (action === "registerReceipt") {
    const no = text(fields.receiptNo, 80, true);
    const amount = money(fields.amount);
    if (!no || amount === null) return NextResponse.json({ ok: false, error: "receipt number and a valid non-negative amount are required" }, { status: 400 });
    if (fields.evidenceUrl && !validHttpUrl(fields.evidenceUrl)) return NextResponse.json({ ok: false, error: "evidence URL must be a valid http(s) URL" }, { status: 400 });
  }
  if (action === "updateReceiptEvidence" &&
      (!text(fields.receiptNo, 80, true) || !validHttpUrl(fields.evidenceUrl))) {
    return NextResponse.json({ ok: false, error: "receipt number and a valid evidence URL are required" }, { status: 400 });
  }
  if (action === "recordReceiptException" &&
      (!text(fields.type, 80, true) || !text(fields.details, 2000, true) ||
       !["review", "warning", "critical"].includes(String(fields.severity || "review")))) {
    return NextResponse.json({ ok: false, error: "exception type, severity, and details are required" }, { status: 400 });
  }
  if (action === "addFilingEvidence" &&
      (!text(fields.name, 200, true) || (fields.contentUrl && !validHttpUrl(fields.contentUrl)))) {
    return NextResponse.json({ ok: false, error: "evidence name and a valid URL are required" }, { status: 400 });
  }
  if (action === "recordDailyReconciliation") {
    const totals = ["receiptTotal", "cashTotal", "mobileMoneyTotal", "bankTotal", "outstandingTotal"];
    if (totals.some((key) => money(fields[key]) === null)) return NextResponse.json({ ok: false, error: "reconciliation totals must be valid non-negative amounts" }, { status: 400 });
  }
  try {
    const res = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: config.token, action, fields }),
      redirect: "manual",
      cache: "no-store",
    });
    const location = res.headers.get("location");
    const result = res.status >= 300 && res.status < 400 && location
      ? await fetch(new URL(location, config.url), { cache: "no-store" })
      : res;
    const data = await result.json().catch(() => ({}));
    if (!data.ok) return NextResponse.json(data, { status: 502 });
    auditWrite("compliance", "-", `${action} · ${body.fields?.period || body.fields?.receiptNo || ""}`);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}
