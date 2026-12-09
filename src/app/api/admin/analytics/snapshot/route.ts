import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { buildAnalyticsSnapshot } from "@/lib/analytics-snapshot";

export async function GET(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) return NextResponse.json({ ok: false, error: "Stock writer not configured" }, { status: 503 });
  const days = Number(new URL(req.url).searchParams.get("days") || 30);
  const get = async (kind: string) => {
    const res = await fetch(`${url}?token=${encodeURIComponent(token)}&kind=${kind}${kind === "log" ? "&n=5000" : ""}`, { cache: "no-store" });
    return res.json().catch(() => ({}));
  };
  try {
    const [log, receipts, leads] = await Promise.all([get("log"), get("receipts"), get("leads")]);
    return NextResponse.json({
      ok: true,
      snapshot: buildAnalyticsSnapshot({
        log: Array.isArray(log.rows) ? log.rows : [],
        receipts: Array.isArray(receipts.receipts) ? receipts.receipts : [],
        leads: Array.isArray(leads.leads) ? leads.leads : [],
        windowDays: days,
        logAvailable: log.ok === true,
        receiptsAvailable: receipts.ok === true,
        leadsAvailable: leads.ok === true,
      }),
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}
