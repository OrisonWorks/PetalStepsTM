"use client";

import { useState } from "react";

type Snapshot = {
  analytics?: {
    log?: Array<{ action?: string; note?: string }>;
    receipts?: Array<{ status?: string }>;
    outcomes?: { interestToSaleRate?: number; openLeads?: number; unansweredQuestions?: number; paymentQuestions?: number };
  };
  pettyCash?: { entries?: Array<{ status?: string; amount?: string | number }> };
  compliance?: { register?: Array<{ status?: string }> };
};

function answer(question: string, snapshot: Snapshot) {
  const q = question.toLowerCase();
  const log = snapshot.analytics?.log || [];
  const petty = snapshot.pettyCash?.entries || [];
  const receipts = snapshot.compliance?.register || snapshot.analytics?.receipts || [];
  if (q.includes("low") || q.includes("stock")) {
    return "Open Stock and use the Low stock filter. This assistant can answer stock totals after the next read-only data connector is enabled.";
  }
  if (q.includes("evidence") || q.includes("receipt")) {
    const missing = log.filter((r) => r.action === "sold" && !/receipt/i.test(String(r.note || ""))).length;
    return `${missing} logged sale${missing === 1 ? "" : "s"} currently appear${missing === 1 ? "s" : ""} to need receipt evidence. Open Compliance → Backfill receipts for older sales to review them.`;
  }
  if (q.includes("petty") || q.includes("cash") || q.includes("approval")) {
    const pending = petty.filter((r) => ["submitted", "approved"].includes(String(r.status))).length;
    return `${pending} petty-cash entr${pending === 1 ? "y is" : "ies are"} awaiting payment or approval. Open Petty Cash to review and act on them.`;
  }
  if (q.includes("valid") || q.includes("register")) {
    const valid = receipts.filter((r) => ["valid", "Valid sale"].includes(String(r.status))).length;
    return `${valid} receipt record${valid === 1 ? "" : "s"} currently have a valid status. Receipt photos and the physical book remain the source evidence.`;
  }
  if (q.includes("lead") || q.includes("follow") || q.includes("conversion") || q.includes("sale rate")) {
    const o = snapshot.analytics?.outcomes;
    return `${o?.openLeads ?? 0} open follow-up lead${o?.openLeads === 1 ? "" : "s"} remain. Interest-to-sale conversion is ${o?.interestToSaleRate ?? 0}%. Open Leads to contact eligible customers; human confirmation is required before recording a sale.`;
  }
  if (q.includes("question") || q.includes("complaint") || q.includes("payment confusion")) {
    const o = snapshot.analytics?.outcomes;
    return `${o?.unansweredQuestions ?? 0} customer question${o?.unansweredQuestions === 1 ? "" : "s"} were logged as unanswered, including ${o?.paymentQuestions ?? 0} payment-related question${o?.paymentQuestions === 1 ? "" : "s"}. Review repeated questions and update the storefront FAQ or hand off to WhatsApp.`;
  }
  return "I can help with read-only outcomes: open leads, interest-to-sale conversion, unanswered questions, payment demand, low stock, sales evidence, petty-cash approvals, and receipt records.";
}

export function AdminAssistantPanel() {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    try {
      const [analytics, pettyCash, compliance] = await Promise.all([
        fetch("/api/admin/analytics", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/petty-cash", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/compliance", { cache: "no-store" }).then((r) => r.json()),
      ]);
      const snapshot = { analytics, pettyCash, compliance };
      const ai = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, context: snapshot }),
      }).then((r) => r.json()).catch(() => ({}));
      setResult(ai.ok ? String(ai.answer) : answer(question, snapshot));
    } catch {
      setResult("I could not read the admin records. Try Refresh data, then ask again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Read-only assistant</p>
      <h2 className="mt-1 text-xl font-semibold text-stone-800">Ask about your operations</h2>
      <p className="mt-1 text-sm text-stone-500">Answers use current admin records. No stock, receipt, or cash record can be changed here.</p>
      <form onSubmit={ask} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Which sales are missing evidence?"
          aria-label="Ask the admin assistant"
          className="min-w-0 flex-1 rounded-xl border border-violet-100 bg-white px-3 py-2 text-sm outline-none focus:border-violet-300"
        />
        <button disabled={loading} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {loading ? "Reading…" : "Ask"}
        </button>
      </form>
      {result && <p className="mt-4 rounded-xl bg-white p-3 text-sm text-stone-700">{result}</p>}
      <p className="mt-3 text-xs text-stone-400">AI provider integration can be enabled later; write actions will always require explicit confirmation.</p>
    </section>
  );
}
