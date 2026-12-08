import { NextResponse } from "next/server";

const hits = new Map<string, { count: number; resetAt: number }>();

function allowed(req: Request) {
  const ip = req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "all";
  const now = Date.now();
  const current = hits.get(ip);
  if (!current || now > current.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  current.count += 1;
  return current.count <= 30;
}

export async function POST(req: Request) {
  if (!allowed(req)) return NextResponse.json({ ok: false, error: "rate limited" }, { status: 429 });
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) return NextResponse.json({ ok: false }, { status: 503 });
  const body = await req.json().catch(() => ({}));
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 240) : "";
  if (!question) return NextResponse.json({ ok: false, error: "question required" }, { status: 400 });
  const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 30) : "other";
  const answered = body.answered === true;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token, action: "logEvent", event: "question", model: "site-chat",
        note: `topic=${topic}; answered=${answered ? "yes" : "no"}; ${question}`,
      }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    return NextResponse.json({ ok: response.ok && data.ok === true }, { status: response.ok && data.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
