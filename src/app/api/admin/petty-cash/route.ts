import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { dateInPeriod, dateNotFuture, isoDate, money, period, text, validHttpUrl } from "@/lib/validation";

async function auth() {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) return null;
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  return url && token ? { url, token } : null;
}

async function writerPost(config: { url: string; token: string }, action: string, fields: Record<string, unknown>) {
  const res = await fetch(config.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "manual",
    body: JSON.stringify({ token: config.token, action, fields }),
    cache: "no-store",
  });
  const location = res.headers.get("location");
  const result = res.status >= 300 && res.status < 400 && location
    ? await fetch(new URL(location, config.url), { cache: "no-store" })
    : res;
  return result.json().catch(() => ({}));
}

export async function GET() {
  const config = await auth();
  if (!config) return NextResponse.json({ ok: false, error: "Unauthorized or not configured" }, { status: 401 });
  try {
    const res = await fetch(
      `${config.url}?token=${encodeURIComponent(config.token)}&kind=pettyCash`,
      { cache: "no-store" }
    );
    const data = await res.json().catch(() => ({}));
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
  if (!["createPettyCash", "updatePettyCashStatus", "recordPettyCashReconciliation"].includes(action)) {
    return NextResponse.json({ ok: false, error: "Unsupported petty cash action" }, { status: 400 });
  }
  const fields = body.fields && typeof body.fields === "object" ? body.fields : {};
  if (action === "createPettyCash" || action === "recordPettyCashReconciliation") {
    const date = isoDate(fields.date);
    const selectedPeriod = period(fields.period);
    if (!date || !dateNotFuture(date) || !selectedPeriod || !dateInPeriod(date, selectedPeriod)) {
      return NextResponse.json({ ok: false, error: "date must be real, not future, and match the selected period" }, { status: 400 });
    }
  }
  if (action === "createPettyCash") {
    if (!text(fields.category, 80, true) || money(fields.amount, { positive: true }) === null) {
      return NextResponse.json({ ok: false, error: "category and a positive valid amount are required" }, { status: 400 });
    }
    if (fields.receiptUrl && !validHttpUrl(fields.receiptUrl)) return NextResponse.json({ ok: false, error: "receipt URL must be a valid http(s) URL" }, { status: 400 });
  }
  if (action === "recordPettyCashReconciliation" &&
      (money(fields.openingBalance) === null || money(fields.countedBalance) === null)) {
    return NextResponse.json({ ok: false, error: "opening and counted balances must be valid non-negative amounts" }, { status: 400 });
  }
  try {
    const data = await writerPost(config, action, fields);
    return NextResponse.json(data, { status: data.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}
