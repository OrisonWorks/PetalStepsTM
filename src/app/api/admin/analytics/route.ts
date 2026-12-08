import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";

// Aggregated reads for the admin dashboard + analytics tab: pulls LOG,
// RECEIPTS (keys stripped) and SUBSCRIBERS from the sheet writer in one
// call. Aggregation happens client-side.
export async function GET() {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) {
    return NextResponse.json({ ok: false, error: "Stock writer not configured" }, { status: 503 });
  }
  const get = async (qs: string) => {
    const res = await fetch(`${url}?token=${encodeURIComponent(token)}&${qs}`, { cache: "no-store" });
    return res.json().catch(() => ({}));
  };
  try {
    const [log, receipts, subs, leads] = await Promise.all([
      get("kind=log&n=5000"),
      get("kind=receipts"),
      get("kind=subscribers"),
      get("kind=leads"),
    ]);
    const rows = Array.isArray(log.rows) ? log.rows : [];
    const interests = rows.filter((r: { action?: string }) => r.action === "interest").length;
    const sold = rows.filter((r: { action?: string }) => r.action === "sold").length;
    const questions = rows.filter((r: { action?: string }) => r.action === "question");
    const paymentQuestions = questions.filter((r: { note?: string }) => /topic=payment/.test(String(r.note || ""))).length;
    const unansweredQuestions = questions.filter((r: { note?: string }) => /answered=no/.test(String(r.note || ""))).length;
    return NextResponse.json({
      ok: true,
      log: log.rows || [],
      receipts: receipts.receipts || [],
      subscribers: subs.subscribers || [],
      leads: leads.leads || [],
      outcomes: {
        interestToSaleRate: interests ? Math.round((sold / interests) * 100) : 0,
        openLeads: Array.isArray(leads.leads) ? leads.leads.filter((r: { status?: string }) => !["converted", "closed"].includes(String(r.status || "open"))).length : 0,
        questions: questions.length,
        paymentQuestions,
        unansweredQuestions,
      },
      receiptsSupported: receipts.ok === true,
      logSupported: log.ok === true,
      subsSupported: subs.ok === true,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}
