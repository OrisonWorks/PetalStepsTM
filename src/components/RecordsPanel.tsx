"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

type RecordRow = {
  key: string;
  when: string;
  source: string;
  type: string;
  description: string;
  amount: string;
  status: string;
  evidence?: string;
};

const fieldCls = "rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";
const esc = (value: unknown) => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

function downloadExcel(name: string, rows: RecordRow[]) {
  const table = `<table><thead><tr>${["When", "Source", "Type", "Description", "Amount", "Status"].map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
    rows.map((r) => `<tr>${[r.when, r.source, r.type, r.description, r.amount, r.status].map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")
  }</tbody></table>`;
  const html = `<html><head><meta charset="utf-8"></head><body>${table}</body></html>`;
  const blob = new Blob([html], { type: "application/vnd.ms-excel" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function downloadPdf(name: string, rows: RecordRow[]) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(15);
  doc.text("Petal Steps — Records", 14, 15);
  autoTable(doc, {
    startY: 22,
    head: [["When", "Source", "Type", "Description", "Amount", "Status"]],
    body: rows.map((r) => [r.when, r.source, r.type, r.description, r.amount, r.status]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [225, 29, 72] },
  });
  doc.save(name);
}

function downloadCsv(name: string, rows: RecordRow[]) {
  const quote = (v: unknown) => `"${String(v ?? "").replace(/"/g, "\"\"")}"`;
  const csv = [
    ["When", "Source", "Type", "Description", "Amount", "Status"],
    ...rows.map((r) => [r.when, r.source, r.type, r.description, r.amount, r.status]),
  ].map((row) => row.map(quote).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function RecordsPanel() {
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState("all");
  const [period, setPeriod] = useState("");
  const [search, setSearch] = useState("");
  const [savedView, setSavedView] = useState("all");
  const [selected, setSelected] = useState<RecordRow | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [analytics, compliance, petty] = await Promise.all([
        fetch("/api/admin/analytics", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/compliance", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/admin/petty-cash", { cache: "no-store" }).then((r) => r.json()),
      ]);
      const next: RecordRow[] = [];
      const receiptEvidence = new Map<string, string>(
        (compliance.register || [])
          .filter((r: { receipt_no?: string; evidence_url?: string }) => r.receipt_no && r.evidence_url)
          .map((r: { receipt_no?: string; evidence_url?: string }) => [String(r.receipt_no), String(r.evidence_url)])
      );
      const saleEvidence = new Map<string, string>(
        (compliance.saleEvidence || []).map((r: { sale_ts?: string; model?: string; size?: string; receipt_no?: string; evidence_url?: string }) => [
          `${r.sale_ts}|${r.model}|${r.size}`,
          receiptEvidence.get(String(r.receipt_no || "")) || r.evidence_url || "",
        ])
      );
      (analytics.log || []).forEach((r: { ts?: string; action?: string; model?: string; size?: string; note?: string }, index: number) =>
        next.push({
          key: `Activity-${index}`,
          when: String(r.ts || ""),
          source: "Activity",
          type: String(r.action || ""),
          description: `${r.model || ""} EU ${r.size || ""} ${r.note || ""}`.trim(),
          amount: "",
          status: "",
          evidence: String(r.action || "").toLowerCase() === "sold"
            ? saleEvidence.get(`${r.ts}|${r.model}|${r.size}`) || undefined
            : undefined,
        })
      );
      (analytics.receipts || []).forEach((r: { date?: string; no?: string; client?: string; amount?: string | number; items?: string }) =>
        next.push({ key: `Receipts-${next.length}`, when: String(r.date || ""), source: "Receipts", type: "receipt", description: `${r.no || ""} · ${r.client || ""} · ${r.items || ""}`.trim(), amount: r.amount == null ? "" : `K${r.amount}`, status: "issued" })
      );
      (compliance.register || []).forEach((r: { issue_date?: string; receipt_no?: string; client?: string; amount?: string | number; status?: string; evidence_url?: string }) =>
        next.push({ key: `Compliance-${next.length}`, when: String(r.issue_date || ""), source: "Compliance", type: "physical receipt", description: `${r.receipt_no || ""} · ${r.client || ""}`.trim(), amount: r.amount == null ? "" : `K${r.amount}`, status: String(r.status || ""), evidence: r.evidence_url })
      );
      (compliance.exceptions || []).forEach((r: { created_ts?: string; type?: string; receipt_no?: string; details?: string; status?: string }) =>
        next.push({ key: `Compliance-${next.length}`, when: String(r.created_ts || ""), source: "Compliance", type: "exception", description: `${r.type || ""} ${r.receipt_no || ""} ${r.details || ""}`.trim(), amount: "", status: String(r.status || "") })
      );
      (compliance.reconciliations || []).forEach((r: { date?: string; difference?: string; status?: string; notes?: string }) =>
        next.push({ key: `Compliance-${next.length}`, when: String(r.date || ""), source: "Compliance", type: "daily reconciliation", description: String(r.notes || ""), amount: r.difference ? `K${r.difference}` : "", status: String(r.status || "") })
      );
      (petty.entries || []).forEach((r: { date?: string; type?: string; category?: string; payee?: string; amount?: string | number; status?: string; receipt_url?: string }) =>
        next.push({ key: `Petty Cash-${next.length}`, when: String(r.date || ""), source: "Petty Cash", type: String(r.type || ""), description: `${r.category || ""} · ${r.payee || ""}`.trim(), amount: r.amount == null ? "" : `K${r.amount}`, status: String(r.status || ""), evidence: r.receipt_url })
      );
      (petty.reconciliations || []).forEach((r: { date?: string; difference?: string; status?: string; notes?: string }) =>
        next.push({ key: `Petty Cash-${next.length}`, when: String(r.date || ""), source: "Petty Cash", type: "cash reconciliation", description: String(r.notes || ""), amount: r.difference ? `K${r.difference}` : "", status: String(r.status || "") })
      );
      setRows(next.sort((a, b) => b.when.localeCompare(a.when)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load records");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (source === "all" || r.source === source) &&
      (!period || r.when.slice(0, 7) === period) &&
      (savedView === "all" ||
        (savedView === "approval" && ["submitted", "approved"].includes(r.status)) ||
        (savedView === "evidence" && r.source === "Activity" && r.type.toLowerCase() === "sold" && !r.evidence) ||
        (savedView === "month" && r.when.slice(0, 7) === new Date().toISOString().slice(0, 7))) &&
      (!q || [r.when, r.source, r.type, r.description, r.amount, r.status].some((v) => v.toLowerCase().includes(q)))
    );
  }, [period, rows, savedView, search, source]);

  if (loading) return <p className="rounded-xl bg-white p-5 text-sm text-stone-500">Loading all records…</p>;
  return (
    <section className="space-y-4">
      <div><h2 className="text-xl font-semibold text-stone-800">All Records</h2><p className="text-sm text-stone-500">A unified, searchable view of activity, receipts, compliance, and petty cash.</p></div>
      <div className="flex flex-wrap gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search every record…" className={`${fieldCls} min-w-56 flex-1`} />
        <select value={source} onChange={(e) => setSource(e.target.value)} className={fieldCls}><option value="all">All sources</option><option>Activity</option><option>Receipts</option><option>Compliance</option><option>Petty Cash</option></select>
        <input max={new Date().toISOString().slice(0, 7)} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={fieldCls} />
        <button onClick={() => void load()} className="rounded-lg border px-3 py-2 text-sm">Refresh</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {([["all", "All"], ["month", "This month"], ["approval", "Needs approval"], ["evidence", "Missing evidence"]] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setSavedView(key)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${savedView === key ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 text-stone-500"}`}>{label}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <b>{shown.length} records</b>
        <button onClick={() => downloadCsv("petalsteps-selected-records.csv", shown.filter((r) => selectedKeys.includes(r.key)))} disabled={!selectedKeys.length} className="text-rose-600 underline disabled:text-stone-300">Export selected ({selectedKeys.length})</button>
        <button onClick={() => downloadCsv("petalsteps-all-records.csv", shown)} className="text-rose-600 underline">CSV</button>
        <button onClick={() => downloadExcel("petalsteps-all-records.xls", shown)} className="text-rose-600 underline">Excel</button>
        <button onClick={() => void downloadPdf("petalsteps-all-records.pdf", shown).catch(() => toast.error("PDF export failed"))} className="text-rose-600 underline">PDF</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b text-xs text-stone-500"><th className="p-2"><span className="sr-only">Select</span></th><th className="p-2">When</th><th className="p-2">Source</th><th className="p-2">Type</th><th className="p-2">Description</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2"></th></tr></thead><tbody>{shown.map((r) => { const key = r.key; return <tr key={key} className="border-b last:border-0"><td className="p-2"><input type="checkbox" checked={selectedKeys.includes(key)} onChange={() => setSelectedKeys((keys) => keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key])} aria-label={`Select ${r.type} record`} /></td><td className="p-2 whitespace-nowrap">{r.when.slice(0, 19)}</td><td className="p-2">{r.source}</td><td className="p-2">{r.type}</td><td className="p-2">{r.description} {r.evidence && <a href={r.evidence} target="_blank" rel="noreferrer" className="text-rose-600 underline">evidence</a>}</td><td className="p-2">{r.amount}</td><td className="p-2 capitalize">{r.status}</td><td className="p-2"><button type="button" onClick={() => setSelected(r)} className="text-rose-600 underline">Details</button></td></tr>; })}</tbody></table></div>
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-stone-900/30" onClick={() => setSelected(null)}>
          <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-lg font-semibold text-stone-800">Record details</h3><button type="button" onClick={() => setSelected(null)} className="text-sm text-stone-500">Close</button></div>
            <dl className="mt-5 space-y-3 text-sm">
              {Object.entries(selected).map(([key, value]) => key !== "evidence" && <div key={key}><dt className="text-xs font-semibold uppercase tracking-wide text-stone-400">{key}</dt><dd className="mt-1 text-stone-700">{String(value || "—")}</dd></div>)}
            </dl>
            {selected.evidence && <a href={selected.evidence} target="_blank" rel="noreferrer" className="mt-5 inline-block rounded-lg bg-rose-500 px-3 py-2 text-sm font-semibold text-white">Open evidence</a>}
          </aside>
        </div>
      )}
    </section>
  );
}
