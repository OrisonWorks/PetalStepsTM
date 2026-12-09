import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { text } from "@/lib/validation";
import { OPERATIONS_KNOWLEDGE } from "@/lib/operations-knowledge";

export async function POST(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const question = text(body.question, 500, true);
  if (!question) return NextResponse.json({ ok: false, error: "A question is required" }, { status: 400 });
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return NextResponse.json({ ok: false, configured: false }, { status: 503 });
  const endpoint = process.env.AI_BASE_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  const context = JSON.stringify({ ...body.context, operationsKnowledge: OPERATIONS_KNOWLEDGE }).slice(0, 22000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content: "You are a read-only operations assistant for Petal Steps. Answer only from the supplied admin snapshot and operationsKnowledge. Never invent figures. Use decisionSnapshot when present, explain the listed reasons and confidence, and label market findings as directional research. Cite the relevant Admin section and name the relevant knowledge source when answering a policy question. You cannot perform writes, contact customers, approve sales, or bypass evidence gates.",
          },
          { role: "user", content: `Question: ${question}\nAdmin snapshot: ${context}` },
        ],
      }),
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    const content = data?.choices?.[0]?.message?.content;
    if (!response.ok || typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ ok: false, error: "Assistant provider unavailable" }, { status: 502 });
    }
    return NextResponse.json({ ok: true, answer: content.trim(), model });
  } catch {
    return NextResponse.json({ ok: false, error: "Assistant provider unavailable" }, { status: 502 });
  }
}
