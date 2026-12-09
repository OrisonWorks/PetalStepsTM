export type Decision = {
  label: string;
  score: number;
  confidence: number;
  reasons: string[];
};

const localTerms = /\b(zambia|zambian|lusaka|kamwala|kitwe|ndola|copperbelt|livingstone|chipata|kabwe)\b/i;

export function marketFindingDecision(input: {
  topic?: string;
  title?: string;
  insight?: string;
  status?: string;
}): Decision {
  const text = [input.topic, input.title, input.insight].filter(Boolean).join(" ");
  const reasons = [];
  let score = 0;
  if (localTerms.test(text)) {
    score += 60;
    reasons.push("mentions a Zambia or local-market signal");
  }
  if (input.status === "approved") {
    score += 25;
    reasons.push("has been approved for planning");
  } else {
    reasons.push("still needs human review");
  }
  if (input.title && input.insight) {
    score += 15;
    reasons.push("has both a source title and an insight");
  }
  return {
    label: score >= 75 ? "High planning relevance" : score >= 45 ? "Review for relevance" : "Low local signal",
    score,
    confidence: Math.min(0.95, 0.5 + (reasons.length * 0.12)),
    reasons,
  };
}

export function leadPriorityDecision(input: {
  taps?: number;
  lastTs?: string;
  status?: string;
  phone?: string;
}): Decision {
  const reasons = [];
  let score = 0;
  if ((input.status || "open") === "open") {
    score += 35;
    reasons.push("follow-up is still open");
  }
  if ((input.taps || 0) >= 3) {
    score += 30;
    reasons.push("has repeated interest taps");
  } else if ((input.taps || 0) > 0) {
    score += 15;
    reasons.push("has recorded interest");
  }
  if (input.phone) {
    score += 20;
    reasons.push("consented phone contact is available");
  } else {
    reasons.push("no consented phone contact is recorded");
  }
  if (input.lastTs && Date.now() - Date.parse(input.lastTs) < 7 * 864e5) {
    score += 15;
    reasons.push("interest is recent");
  }
  return {
    label: score >= 70 ? "High follow-up priority" : score >= 40 ? "Medium follow-up priority" : "Low follow-up priority",
    score,
    confidence: 0.75,
    reasons,
  };
}

export function paymentEvidenceDecision(input: { note?: string; evidenceUrl?: string }): Decision {
  const text = `${input.note || ""} ${input.evidenceUrl || ""}`;
  const reasons = [];
  if (!input.evidenceUrl && !/proof|receipt|payment/i.test(text)) {
    return { label: "Missing payment evidence", score: 90, confidence: 0.9, reasons: ["no proof or receipt reference is present"] };
  }
  if (/pending|unclear|mismatch|suspicious|incomplete/i.test(text)) {
    reasons.push("record contains an incomplete or review-needed signal");
    return { label: "Review payment evidence", score: 70, confidence: 0.8, reasons };
  }
  return { label: "No payment-risk signal detected", score: 10, confidence: 0.65, reasons: ["available text contains no flagged payment term"] };
}

export function complianceUrgencyDecision(input: { status?: string; dueDate?: string; evidenceUrl?: string }): Decision {
  const status = String(input.status || "open").toLowerCase();
  if (status === "filed" || status === "not_applicable") {
    return { label: "No active compliance exception", score: 0, confidence: 0.95, reasons: ["entry is filed or not applicable"] };
  }
  const days = input.dueDate ? Math.ceil((Date.parse(`${input.dueDate}T00:00:00Z`) - Date.now()) / 864e5) : 999;
  const reasons = [];
  if (days < 0) reasons.push("due date has passed");
  else if (days <= 30) reasons.push("due within 30 days");
  if (!input.evidenceUrl) reasons.push("no evidence link is attached");
  const score = (days < 0 ? 70 : days <= 30 ? 45 : 10) + (!input.evidenceUrl ? 20 : 0);
  return { label: score >= 70 ? "High compliance urgency" : score >= 45 ? "Upcoming compliance action" : "Monitor", score, confidence: 0.9, reasons };
}
