export function isInterestAction(action) {
  return action === "interest";
}

export function requiresSaleEvidence(action) {
  return action === "sold";
}

export function requiresReceiptEvidence(action) {
  return action === "sold";
}

export function preservesHistoricalSale(original, evidence) {
  return { ...original, evidence };
}

export function consentedContactFromNote(note) {
  const match = / · for ([^·]+?) · tel ([^·]+?)\s*(?:·|$)/.exec(String(note || ""));
  return match ? { name: match[1].trim(), phone: match[2].trim() } : null;
}
