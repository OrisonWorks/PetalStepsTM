export type AnalyticsSnapshot = {
  schemaVersion: 1;
  generatedAt: string;
  windowDays: number;
  source: "google-sheets-via-apps-script";
  privacy: {
    customerContactsIncluded: false;
    operationalRecordsMutated: false;
  };
  metrics: {
    interestTaps: number;
    soldPairs: number;
    restocks: number;
    openLeads: number;
    followupUpdates: number;
    questions: number;
    paymentQuestions: number;
    unansweredQuestions: number;
    receiptCount: number;
    receiptRevenue: number;
  };
  demandBySize: Array<{ size: string; taps: number; sold: number }>;
  demandByChannel: Array<{ channel: string; events: number }>;
  dataQuality: {
    logAvailable: boolean;
    receiptsAvailable: boolean;
    leadsAvailable: boolean;
  };
};

type LogRow = { action?: unknown; ts?: unknown; size?: unknown; note?: unknown };
type Receipt = { date?: unknown; amount?: unknown };
type Lead = { status?: unknown };

function inWindow(value: unknown, from: number) {
  const time = Date.parse(String(value || ""));
  return Number.isFinite(time) && time >= from;
}

function amount(value: unknown) {
  return parseInt(String(value || "").replace(/[^0-9]/g, ""), 10) || 0;
}

export function buildAnalyticsSnapshot(input: {
  log: LogRow[];
  receipts: Receipt[];
  leads: Lead[];
  windowDays: number;
  logAvailable: boolean;
  receiptsAvailable: boolean;
  leadsAvailable: boolean;
}): AnalyticsSnapshot {
  const windowDays = Math.max(1, Math.min(365, Math.round(input.windowDays || 30)));
  const from = Date.now() - (windowDays - 1) * 864e5;
  const log = input.log.filter((row) => inWindow(row.ts, from));
  const receipts = input.receipts.filter((row) => inWindow(row.date, from));
  const sizeMap = new Map<string, { taps: number; sold: number }>();
  const channelMap = new Map<string, number>();
  const addSize = (size: unknown, field: "taps" | "sold") => {
    const key = String(size || "").trim();
    if (!key) return;
    const row = sizeMap.get(key) || { taps: 0, sold: 0 };
    row[field] += 1;
    sizeMap.set(key, row);
  };
  const addChannel = (note: unknown) => {
    const match = /(?:^| · )via ([^·]+?)\s*(?:·|$)/i.exec(String(note || ""));
    if (match) channelMap.set(match[1].trim(), (channelMap.get(match[1].trim()) || 0) + 1);
  };
  log.forEach((row) => {
    if (row.action === "interest") addSize(row.size, "taps");
    if (row.action === "sold") addSize(row.size, "sold");
    addChannel(row.note);
  });
  const questions = log.filter((row) => row.action === "question");
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    windowDays,
    source: "google-sheets-via-apps-script",
    privacy: { customerContactsIncluded: false, operationalRecordsMutated: false },
    metrics: {
      interestTaps: log.filter((row) => row.action === "interest").length,
      soldPairs: log.filter((row) => row.action === "sold").length,
      restocks: log.filter((row) => row.action === "restock").length,
      openLeads: input.leads.filter((lead) => !["converted", "closed"].includes(String(lead.status || "open"))).length,
      followupUpdates: log.filter((row) => row.action === "lead_followup").length,
      questions: questions.length,
      paymentQuestions: questions.filter((row) => /topic=payment/i.test(String(row.note || ""))).length,
      unansweredQuestions: questions.filter((row) => /answered=no/i.test(String(row.note || ""))).length,
      receiptCount: receipts.length,
      receiptRevenue: receipts.reduce((sum, row) => sum + amount(row.amount), 0),
    },
    demandBySize: Array.from(sizeMap, ([size, values]) => ({ size, ...values })).sort((a, b) => a.size.localeCompare(b.size)),
    demandByChannel: Array.from(channelMap, ([channel, events]) => ({ channel, events })).sort((a, b) => b.events - a.events),
    dataQuality: {
      logAvailable: input.logAvailable,
      receiptsAvailable: input.receiptsAvailable,
      leadsAvailable: input.leadsAvailable,
    },
  };
}
