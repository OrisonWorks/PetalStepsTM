import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { text } from "@/lib/validation";

export async function POST(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const outcome = body.outcome === "correct" || body.outcome === "needs_correction"
    ? body.outcome
    : "";
  const question = text(body.question, 500, true);
  const correction = text(body.correction, 500, false);
  if (!outcome || !question) {
    return NextResponse.json({ ok: false, error: "Outcome and question are required" }, { status: 400 });
  }
  const note = `${outcome} · question=${question}${correction ? ` · correction=${correction}` : ""}`;
  if (note.length > 300) {
    return NextResponse.json({ ok: false, error: "Keep the question and correction within 300 characters total" }, { status: 400 });
  }
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) {
    return NextResponse.json({ ok: false, error: "Stock writer not configured" }, { status: 503 });
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        action: "logEvent",
        event: "assistant_feedback",
        model: "assistant",
        note,
      }),
      redirect: "manual",
      cache: "no-store",
    });
    const location = response.headers.get("location");
    const result = response.status >= 300 && response.status < 400 && location
      ? await fetch(new URL(location, url), { cache: "no-store" })
      : response;
    const data = await result.json().catch(() => ({}));
    if (!data.ok) return NextResponse.json(data, { status: 502 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Writer unreachable" }, { status: 502 });
  }
}
