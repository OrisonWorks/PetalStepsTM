export type OperationsKnowledgeEntry = {
  id: string;
  title: string;
  summary: string;
  source: string;
  topics: string[];
  guardrail: string;
};

export const OPERATIONS_KNOWLEDGE: OperationsKnowledgeEntry[] = [
  {
    id: "whatsapp-ordering",
    title: "WhatsApp-only ordering",
    summary: "Interest taps show demand; a human confirms availability and the order in WhatsApp before any sale or stock change.",
    source: "README — WhatsApp ordering",
    topics: ["whatsapp", "order", "interest", "sale"],
    guardrail: "Never convert an interest tap into a sale automatically.",
  },
  {
    id: "physical-records",
    title: "Physical-book source records",
    summary: "The physical receipt book and cashbook remain authoritative; Admin records support reconciliation and evidence.",
    source: "README — Physical Book Mode",
    topics: ["receipt", "cashbook", "physical book", "source record"],
    guardrail: "Do not treat OCR, a digest, or an Assistant answer as authoritative evidence.",
  },
  {
    id: "sale-evidence",
    title: "Sale evidence gate",
    summary: "New sold writes require a valid registered sale receipt and photo evidence. Remove and historical backfill remain separate workflows.",
    source: "README — Compliance and receipt evidence",
    topics: ["sold", "receipt", "evidence", "remove", "backfill"],
    guardrail: "The Assistant cannot approve, record, or bypass a sale evidence gate.",
  },
  {
    id: "lead-follow-up",
    title: "Lead follow-up",
    summary: "Leads represent unfulfilled style/size demand. Follow-up statuses are append-only context and do not record sales automatically.",
    source: "README — Outcome-based operations",
    topics: ["lead", "follow-up", "demand", "customer"],
    guardrail: "Customer messaging and sale recording require human approval.",
  },
  {
    id: "compliance-preparation",
    title: "Compliance preparation",
    summary: "The calendar and digest prepare reminders; official portals, source records, payment evidence, and accountant sign-off remain authoritative.",
    source: "README — Compliance calendar",
    topics: ["compliance", "calendar", "NAPSA", "PAYE", "ZRA", "digest"],
    guardrail: "No reminder marks a filing complete or submits to an authority.",
  },
  {
    id: "market-research",
    title: "Market Brief research",
    summary: "Public source findings are directional research with retained links and human review before planning or publishing.",
    source: "README — Market Brief",
    topics: ["market", "social", "Zambia", "Instagram", "Facebook", "TikTok", "Reddit", "YouTube"],
    guardrail: "Do not present findings as verified market statistics or publish them automatically.",
  },
];

export function relevantOperationsKnowledge(question: string) {
  const q = question.toLowerCase();
  const matches = OPERATIONS_KNOWLEDGE.filter((entry) =>
    entry.topics.some((topic) => q.includes(topic.toLowerCase()))
  );
  return matches.length ? matches : OPERATIONS_KNOWLEDGE;
}
