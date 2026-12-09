"use client";

import { useState } from "react";
import { complianceUrgencyDecision, leadPriorityDecision, marketFindingDecision, paymentEvidenceDecision } from "@/lib/decision-models";

type Snapshot = {
  analytics?: {
    log?: Array<{ action?: string; note?: string }>;
    receipts?: Array<{ status?: string }>;
    outcomes?: { interestToSaleRate?: number; openLeads?: number; unansweredQuestions?: number; paymentQuestions?: number };
  };
  pettyCash?: { entries?: Array<{ status?: string; amount?: string | number }> };
  compliance?: { register?: Array<{ status?: string }> };
  leads?: { leads?: Array<{ model?: string; size?: string; taps?: number; lastTs?: string; status?: string; phone?: string }> };
  digest?: { marketBriefSummary?: { total?: number; localSignals?: number; channels?: Array<{ name: string; count: number }> } };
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
  if (q.includes("market") || q.includes("zambia") || q.includes("social") || q.includes("insight")) {
    const summary = snapshot.digest?.marketBriefSummary;
    return `${summary?.total ?? 0} public market findings are in the current window, including ${summary?.localSignals ?? 0} Zambia/Lusaka-area signals. Review the source-linked highlights in Digest; these are directional findings, not verified market statistics.`;
  }
  if (q.includes("priority") || q.includes("risk") || q.includes("decision") || q.includes("urgent")) {
    const leads = snapshot.leads?.leads || [];
    const highLeads = leads.filter((lead) => leadPriorityDecision(lead).label === "High follow-up priority").length;
    const compliance = snapshot.compliance?.register || [];
    const urgentCompliance = compliance.filter((item) => complianceUrgencyDecision(item).score >= 70).length;
    const paymentFlags = log.filter((row) => row.action === "question" && /payment|proof|incomplete|mismatch/i.test(String(row.note || "")))
      .filter((row) => paymentEvidenceDecision({ note: row.note }).score >= 70).length;
    return `Decision signals: ${highLeads} high-priority lead${highLeads === 1 ? "" : "s"}, ${urgentCompliance} high-urgency compliance item${urgentCompliance === 1 ? "" : "s"}, and ${paymentFlags} payment-evidence flag${paymentFlags === 1 ? "" : "s"}. Each is explainable and read-only; open the relevant section before acting.`;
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
      const [analytics, pettyCash, compliance, leads, digest] = await Promise.all([
        fetch("/api/admin/analytics", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/petty-cash", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/compliance", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/leads", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/digest", { cache: "no-store" }).then((r) => r.json()),
      ]);
      const snapshot = { analytics, pettyCash, compliance, leads, digest };
      const decisionSnapshot = {
        leadPriorities: (leads.leads || []).slice(0, 30).map((lead: Parameters<typeof leadPriorityDecision>[0]) => ({ ...lead, decision: leadPriorityDecision(lead) })),
        complianceUrgency: (compliance.register || []).slice(0, 30).map((item: Parameters<typeof complianceUrgencyDecision>[0]) => ({ ...item, decision: complianceUrgencyDecision(item) })),
        paymentEvidence: (analytics.log || []).filter((row: { action?: string }) => row.action === "question").slice(-30).map((row: { note?: string }) => ({ decision: paymentEvidenceDecision({ note: row.note }) })),
        marketSummary: digest.marketBriefSummary || null,
      };
      const ai = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, context: { ...snapshot, decisionSnapshot } }),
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
