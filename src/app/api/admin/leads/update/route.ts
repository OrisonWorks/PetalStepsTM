import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";

const STATUSES = new Set(["contacted", "waiting", "converted", "closed"]);

export async function POST(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const size = Number(body.size);
  const status = typeof body.status === "string" ? body.status : "";
  if (!model || !Number.isInteger(size) || size < 35 || size > 45 || !STATUSES.has(status)) {
    return NextResponse.json({ ok: false, error: "valid lead and status required" }, { status: 400 });
  }
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) return NextResponse.json({ ok: false, error: "Stock writer not configured" }, { status: 503 });
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token, action: "logEvent", event: "lead_followup", model, size,
        note: `status=${status}${typeof body.note === "string" ? `; ${body.note.slice(0, 120)}` : ""}`,
      }),
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.ok && data.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false, error: "writer unreachable" }, { status: 502 });
  }
}
