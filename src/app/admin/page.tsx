"use client";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { toast } from "sonner";
import type { Product } from "@/lib/products";
import { totalPairs } from "@/lib/products";
import { amountInWords } from "@/lib/money-words";
import { waLink } from "@/lib/utils";
import { parseCsv } from "@/lib/csv";
import { useConfirm } from "@/components/ConfirmDialog";
import { Pager, usePager } from "@/components/Pager";
import { CompliancePanel } from "@/components/CompliancePanel";
import { DigestPanel } from "@/components/DigestPanel";
import { PettyCashPanel } from "@/components/PettyCashPanel";
import { RecordsPanel } from "@/components/RecordsPanel";
import { AdminAssistantPanel } from "@/components/AdminAssistantPanel";
import { AdminAssistantBubble } from "@/components/AdminAssistantBubble";
import { CampaignSandboxPanel } from "@/components/CampaignSandboxPanel";

const CATEGORIES = ["matte", "glossy", "statement", "red-bottom"] as const;

const inputCls =
  "w-full rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";

type LogRow = { ts: string; action: string; model: string; size: string; note: string };

type Subscriber = { ts: string; email: string; status?: string };

type ReceiptRow = {
  no: string; date: string; client: string; phone: string; items: string;
  amount: string | number; method: string; area?: string; heard?: string;
};

type AnalyticsData = {
  log: LogRow[];
  receipts: ReceiptRow[];
  subscribers: Subscriber[];
  receiptsSupported: boolean;
  logSupported: boolean;
  subsSupported: boolean;
  outcomes?: { interestToSaleRate: number; openLeads: number; questions: number; paymentQuestions: number; unansweredQuestions: number };
};

// One shared fetch of log + receipts + subscribers for every admin panel.
function useAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/analytics", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        setData({
          log: json.log || [],
          receipts: json.receipts || [],
          subscribers: json.subscribers || [],
          receiptsSupported: json.receiptsSupported === true,
          logSupported: json.logSupported !== false,
          subsSupported: json.subsSupported !== false,
          outcomes: json.outcomes,
        });
      } else {
        setData(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { data, loading, reload: load };
}

const dayOf = (ts: string | number | Date) => String(ts).slice(0, 10);

// Maps a log row to the counter it affects. `undo` rows carry the same
// "a→b" stock note as the write they reversed, so the direction says which
// bucket to decrement: next>prev reversed a sale, next<prev a restock.
const countAction = (r: LogRow): { kind: string; sign: number } => {
  if (r.action === "void") return { kind: "void", sign: 1 };
  if (r.action !== "undo") return { kind: r.action, sign: 1 };
  const m = String(r.note || "").split("→").map((x) => parseInt(x, 10));
  if (String(r.note || "").includes("· remove")) return { kind: "remove", sign: -1 };
  return m.length === 2 && m.every((x) => !isNaN(x))
    ? { kind: m[1] > m[0] ? "sold" : "restock", sign: -1 }
    : { kind: "undo", sign: 1 };
};

// Pairs each `undo` with the original write it reversed — same model+size
// and the mirror-image note — and zeroes BOTH, so the sale is removed from
// the day it happened (not netted off the undo's day). An undo whose
// original predates the fetched window keeps its -1 fallback.
// Price stamped on the log row at sale time ("1→2 · K450") so revenue survives
// later price edits and fallback-catalogue reads; legacy rows fall back to the
// current list price.
const salePrice = (r: LogRow, priceBySku: Map<string, number>) => {
  const m = /· K(\d+(?:\.\d+)?)/.exec(String(r.note || ""));
  return m ? parseFloat(m[1]) : priceBySku.get(r.model) || 0;
};

type NetRow = { r: LogRow; kind: string; sign: number };
const netLogRows = (rows: LogRow[]): NetRow[] => {
  const out: NetRow[] = rows.map((r) => ({ r, ...countAction(r) }));
  for (let i = out.length - 1; i >= 0; i--) {
    const u = out[i];
    if (u.sign === 0) continue;
    if (u.r.action === "unvoid") {
      const match = /^unvoid (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.r.note || ""));
      if (!match) continue;
      const voidNote = `void ${match[1]} ${match[3]}`;
      for (let j = i - 1; j >= 0; j--) {
        const v = out[j];
        if (v.sign === 0 || v.r.action !== "void") continue;
        if (v.r.model !== u.r.model || String(v.r.size) !== String(u.r.size) || String(v.r.note) !== voidNote) continue;
        for (let k = j - 1; k >= 0; k--) {
          const o = out[k];
          if (o.sign === 0 || o.r.action !== match[1]) continue;
          if (o.r.model === u.r.model && String(o.r.size) === String(u.r.size) &&
              String(o.r.note) === match[3] && (!match[2] || String(o.r.ts) === match[2])) {
            o.sign = 1;
            v.sign = 0;
            u.sign = 0;
            break;
          }
        }
        break;
      }
      continue;
    }
    if (u.r.action === "void") {
      const match = /^void (sold|remove|restock) (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(u.r.note || ""));
      if (!match) continue;
      for (let j = i - 1; j >= 0; j--) {
        const o = out[j];
        if (o.sign === 0 || o.r.action !== match[1]) continue;
        if (
          o.r.model === u.r.model &&
          String(o.r.size) === String(u.r.size) &&
          String(o.r.note) === match[3] &&
          (!match[2] || String(o.r.ts) === match[2])
        ) {
          o.sign = 0;
          u.sign = 0;
          break;
        }
      }
      continue;
    }
    if (u.r.action !== "undo" || u.kind === "undo") continue;
    const m = String(u.r.note).split("→").map((x) => parseInt(x, 10));
    const mirror = `${m[1]}→${m[0]}`;
    for (let j = i - 1; j >= 0; j--) {
      const o = out[j];
      if (o.sign === 0 || o.r.action !== u.kind) continue;
      // Compare only the first note segment — newer rows carry a price suffix
      // ("1→2 · K450") that isn't part of the mirror.
      if (o.r.model === u.r.model && String(o.r.size) === String(u.r.size) && String(o.r.note).split(" · ")[0] === mirror) {
        o.sign = 0;
        u.sign = 0;
        break;
      }
    }
  }
  return out;
};

const correctedSaleKeys = (rows: LogRow[]) => {
  const corrected = new Set<string>();
  const paired = new Set<number>();
  for (let i = rows.length - 1; i >= 0; i--) {
    const v = rows[i];
    if (v.action !== "void") continue;
    const match = /^void sold (?:(\d{4}-\d{2}-\d{2}T\S+) )?(.*)$/.exec(String(v.note || ""));
    if (!match) continue;
    for (let j = i - 1; j >= 0; j--) {
      const o = rows[j];
      if (paired.has(j) || o.action !== "sold" || o.model !== v.model || String(o.size) !== String(v.size) || String(o.note) !== match[2]) continue;
      if (match[1] && String(o.ts) !== match[1]) continue;
      paired.add(j);
      corrected.add(`${o.model}|${o.size}|${o.ts}`);
      break;
    }
  }
  return corrected;
};

function downloadCsv(name: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    let s = String(v);
    // Leading =, +, -, @ executes as a formula when the CSV is opened in
    // a spreadsheet — prefix with ' so the export stays inert.
    if (/^\s*[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Daily report as a branded PDF: logo header, KPI line, model table.
// jsPDF loads lazily so the admin bundle doesn't pay for it on every page.
async function exportReportPdf(day: string, net: { sold: number; interest: number; restock: number }, modelRows: [string, number, number, number][], styleOf: (model: string) => { name: string; color: string } | null) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF();
  try {
    const blob = await fetch("/brand/logo-mark.png").then((r) => {
      if (!r.ok) throw new Error("logo fetch failed");
      return r.blob();
    });
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
    doc.addImage(dataUrl, "PNG", 14, 10, 15, 15);
  } catch {
    // Logo is decorative — export still works without it.
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(36, 21, 27);
  doc.text("PetalSteps\u2122 — Daily report", 34, 18);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(120, 113, 108);
  doc.text(day, 34, 24);
  doc.setTextColor(36, 21, 27);
  doc.setFontSize(11);
  doc.text(`Pairs sold: ${net.sold}     Order taps: ${net.interest}     Restocks: ${net.restock}`, 14, 36);
  autoTable(doc, {
    startY: 42,
    head: [["Style", "Model", "Sold", "Interest taps", "Restocks"]],
    body: modelRows.map((r) => {
      const s = styleOf(r[0]);
      return [s ? `${s.name} · ${s.color}` : r[0], s ? r[0] : "", String(r[1]), String(r[2]), String(r[3])];
    }),
    styles: { fontSize: 10 },
    headStyles: { fillColor: [244, 63, 94] },
  });
  doc.save(`petal-report-${day}.pdf`);
}

function SubscribersPanel() {
  const { ask, dialog } = useConfirm();
  const [subs, setSubs] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch("/api/admin/subscribers", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setFailed(true);
        return;
      }
      setSubs(data.subscribers || []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const active = subs.filter((s) => !s.status);
  const pg = usePager([...subs].reverse(), 15);
  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(active.map((s) => s.email).join(", "));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copy failed — select the emails manually");
    }
  };

  const optOut = async (email: string) => {
    if (!(await ask({ title: `Opt out ${email}?`, body: "They'll stop receiving newsletters — their email stays on the list marked as opted out.", confirmLabel: "Opt out" }))) return;
    try {
      const res = await fetch("/api/admin/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Couldn't mark opt-out");
        return;
      }
      setSubs((list) => list.map((s) => (s.email === email ? { ...s, status: "stop" } : s)));
      toast.success(`${email} opted out`);
    } catch {
      toast.error("Couldn't mark opt-out — network error");
    }
  };

  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold text-stone-800">Petal List subscribers</h2>
        {!loading && !failed && (
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-600">
            {active.length} active{subs.length - active.length ? ` · ${subs.length - active.length} opted out` : ""}
          </span>
        )}
        {subs.length > 0 && (
          <button
            onClick={copyAll}
            className="ml-auto rounded-lg bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-600"
          >
            {copied ? "Copied!" : "Copy all emails"}
          </button>
        )}
      </div>
      {loading ? (
        <p className="mt-4 text-sm text-stone-400">Loading…</p>
      ) : failed ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Couldn't load the mailing list — the sheet writer may be down or out of date.
          <button onClick={load} className="ml-3 font-semibold underline">Retry</button>
        </div>
      ) : subs.length === 0 ? (
        <p className="mt-4 py-6 text-center text-sm text-stone-400">
          No subscribers yet — signups from the site footer appear here.
        </p>
      ) : (
        <div className="overflow-x-auto">
        <table className="min-w-[420px] mt-4 w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-stone-400">
              <th className="pb-2">Email</th>
              <th className="pb-2 text-right">Subscribed</th>
            </tr>
          </thead>
          <tbody>
            {pg.slice.map((s, i) => (
              <tr key={`${s.email}-${i}`} className="border-t border-rose-50">
                <td className="py-2 font-semibold text-stone-700">
                  {s.email}
                  {s.status && (
                    <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-500">
                      opted out
                    </span>
                  )}
                </td>
                <td className="py-2 text-right text-stone-500">
                  {String(s.ts).slice(0, 16).replace("T", " ")}
                  {!s.status && (
                    <button
                      onClick={() => optOut(s.email)}
                      title="Mark opted out (reply-STOP)"
                      className="ml-3 rounded-lg bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-500 hover:bg-rose-100 hover:text-rose-600"
                    >
                      stop
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
      <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
      <p className="mt-4 text-xs text-stone-400">
        Stored on the SUBSCRIBERS tab of your stock sheet — “Copy all emails” gives the active
        addresses for a BCC email or broadcast tool. Reply-STOP requests: hit “stop” on their row
        and newsletters skip them.
      </p>
      {dialog}
    </div>
  );
}

function ReportsPanel({ products }: { products: Product[] }) {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const [loadedLabel, setLoadedLabel] = useState("");
  const [rows, setRows] = useState<LogRow[]>([]);
  const [saleEvidence, setSaleEvidence] = useState<{ sale_ts: string; model: string; size: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = async (d: string, p: "day" | "week" | "month") => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/report?day=${d}&period=${p}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Report failed");
        return;
      }
      setRows(data.rows || []);
      const compliance = await fetch("/api/admin/compliance", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      setSaleEvidence(compliance.saleEvidence || []);
      setLoaded(true);
      setLoadedLabel(p === "day" ? data.from : `${data.from} → ${data.to}`);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load(day, period);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Net counts: undo+original pairs drop out entirely; unpaired undos
  // decrement the action they reversed.
  const net = { sold: 0, interest: 0, restock: 0 };
  const byModel = new Map<string, number>();
  const interestByModel = new Map<string, number>();
  const restockByModel = new Map<string, number>();
  const priceBySku = useMemo(() => new Map(products.map((p) => [p.sku, p.price])), [products]);
  const revByModel = new Map<string, number>();
  let revenue = 0;
  let missingEvidence = 0;
  const linkedEvidence = new Set(saleEvidence.map((r) => `${r.sale_ts}|${r.model}|${r.size}`));
  netLogRows(rows).forEach(({ r, kind, sign }) => {
    if (kind === "sold" || kind === "restock" || kind === "interest") {
      net[kind as keyof typeof net] += sign;
      if (kind === "sold") {
        if (sign > 0 && !/· receipt\s+\S+/i.test(String(r.note || "")) &&
          !linkedEvidence.has(`${r.ts}|${r.model}|${r.size}`)) missingEvidence += sign;
        byModel.set(r.model, (byModel.get(r.model) || 0) + sign);
        const rev = sign * salePrice(r, priceBySku);
        revByModel.set(r.model, (revByModel.get(r.model) || 0) + rev);
        revenue += rev;
      }
      if (kind === "interest") interestByModel.set(r.model, (interestByModel.get(r.model) || 0) + 1);
      if (kind === "restock") restockByModel.set(r.model, (restockByModel.get(r.model) || 0) + sign);
    }
  });

  const modelRows: [string, number, number, number, number][] = Array.from(
    new Set([...byModel.keys(), ...interestByModel.keys(), ...restockByModel.keys()])
  ).map((m) => [m, byModel.get(m) || 0, interestByModel.get(m) || 0, restockByModel.get(m) || 0, revByModel.get(m) || 0]);
  const pg = usePager(modelRows, 15);
  const bySku = useMemo(() => new Map(products.map((p) => [p.sku, p])), [products]);
  const styleOf = (m: string) => { const p = bySku.get(m); return p ? { name: p.name, color: p.color } : null; };
  const exportPdf = () => {
    exportReportPdf(loadedLabel, net, modelRows.map(([m, s, t, rs]) => [m, s, t, rs] as [string, number, number, number]), styleOf).catch(() => toast.error("PDF export failed"));
  };

  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold text-stone-800">Sales report</h2>
        {(["day", "week", "month"] as const).map((p) => (
          <button
            key={p}
            onClick={() => { setPeriod(p); load(day, p); }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${period === p ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"}`}
          >
            {p}
          </button>
        ))}
        <input
          max={new Date().toISOString().slice(0, 10)}
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          aria-label="Report date"
          className="rounded-lg border border-rose-100 px-3 py-1.5 text-sm outline-none focus:border-rose-300"
        />
        <button
          onClick={() => load(day, period)}
          disabled={loading}
          className="rounded-lg bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40"
        >
          {loading ? "Loading…" : "Load"}
        </button>
        {loaded && modelRows.length > 0 && (
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => downloadCsv(`petal-report-${loadedLabel.replace(/\W+/g, "-")}.csv`, ["model", "name", "colour", "sold", "revenue K", "interest taps", "restocks"], modelRows.map(([m, s, t, rs, rv]) => { const p = bySku.get(m); return [m, p?.name || "", p?.color || "", s, rv, t, rs]; }))}
              className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-200"
            >
              CSV / Excel
            </button>
            <button
              onClick={exportPdf}
              className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-200"
            >
              Export PDF
            </button>
          </div>
        )}
      </div>
      {loaded && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-5">
            <div className="rounded-xl bg-rose-50 p-3">
              <strong className="block text-2xl text-rose-600">{net.sold}</strong>
              <span className="text-xs text-stone-500">pairs sold</span>
            </div>
            <div className="rounded-xl bg-emerald-50 p-3">
              <strong className="block text-2xl text-emerald-600">K{revenue.toLocaleString()}</strong>
              <span className="text-xs text-stone-500">est. revenue</span>
            </div>
            <div className="rounded-xl bg-stone-50 p-3">
              <strong className="block text-2xl text-stone-700">{net.interest}</strong>
              <span className="text-xs text-stone-500">order taps</span>
            </div>
            <div className="rounded-xl bg-stone-50 p-3">
              <strong className="block text-2xl text-stone-700">{net.restock}</strong>
              <span className="text-xs text-stone-500">restocks</span>
            </div>
            <div className={`rounded-xl p-3 ${missingEvidence ? "bg-amber-50" : "bg-emerald-50"}`}>
              <strong className={`block text-2xl ${missingEvidence ? "text-amber-700" : "text-emerald-600"}`}>{missingEvidence}</strong>
              <span className="text-xs text-stone-500">sales missing evidence</span>
            </div>
          </div>
          {missingEvidence > 0 && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">New sales require a receipt number. Older sales without one remain visible for cleanup and must be linked or documented before period approval.</p>}
          <div className="overflow-x-auto">
          <table className="min-w-[480px] mt-4 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-stone-400">
                <th className="pb-2">Style</th>
                <th className="pb-2 text-right">Sold</th>
                <th className="pb-2 text-right">Revenue</th>
                <th className="pb-2 text-right">Interest taps</th>
                <th className="pb-2 text-right">Restocks</th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.map(([m, sold, taps, restocks, rev]) => (
                <tr key={m} className="border-t border-rose-50">
                  <td className="py-2">
                    <span className="font-semibold text-stone-700">{(() => { const s = styleOf(m); return s ? `${s.name} · ${s.color}` : m; })()}</span>
                    {bySku.has(m) && <span className="block text-xs text-stone-400">{m}</span>}
                  </td>
                  <td className="py-2 text-right">{sold}</td>
                  <td className="py-2 text-right font-semibold text-emerald-600">{rev ? `K${rev.toLocaleString()}` : "—"}</td>
                  <td className="py-2 text-right text-stone-500">{taps}</td>
                  <td className="py-2 text-right text-stone-500">{restocks}</td>
                </tr>
              ))}
              {net.sold === 0 && net.interest === 0 && net.restock === 0 && (
                <tr><td colSpan={5} className="py-6 text-center text-stone-400">No activity this {period}</td></tr>
              )}
            </tbody>
          </table>
          </div>
          <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
        </>
      )}
    </div>
  );
}

function ReceiptPanel({ products }: { products: Product[] }) {
  const { ask, dialog } = useConfirm();
  const { data: aData } = useAnalytics();
  const [form, setForm] = useState({
    client: "",
    phone: "",
    email: "",
    items: "",
    amount: "",
    words: "",
    method: "Cash",
    balance: "",
    note: "",
    area: "",
    heard: "",
  });
  const knownPhones = new Set((aData?.receipts || []).map((r) => String(r.phone || "").replace(/[^0-9]/g, "")).filter(Boolean));
  const isRepeat = form.phone.replace(/[^0-9]/g, "").length > 5 && knownPhones.has(form.phone.replace(/[^0-9]/g, ""));
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ no: string; key: string } | null>(null);
  const [skuPick, setSkuPick] = useState("");
  const [sizePick, setSizePick] = useState("");

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const amountNum = parseInt(form.amount.replace(/[^0-9]/g, ""), 10) || 0;

  const addItem = () => {
    const p = products.find((q) => q.sku === skuPick);
    if (!p) return;
    const line = `${p.name} (${p.sku})${sizePick ? ` — EU ${sizePick}` : ""} — K${p.price}`;
    const items = form.items ? form.items + "\n" + line : line;
    const amount = String((parseInt(form.amount.replace(/[^0-9]/g, ""), 10) || 0) + p.price);
    setForm((f) => ({ ...f, items, amount, words: amountInWords(parseInt(amount, 10)) }));
    setSkuPick("");
    setSizePick("");
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client.trim()) return toast.error("Client name required");
    if (!(amountNum > 0)) return toast.error("Amount must be a positive number");
    if (!(await ask({ title: `Create receipt for ${form.client.trim()}?`, body: `K${amountNum} — this writes to the sheet${form.email.trim() ? " and emails the client" : ""}.`, confirmLabel: "Create receipt" }))) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Receipt failed");
        return;
      }
      setCreated({ no: d.no, key: d.key || "" });
      toast.success(`Receipt ${d.no} created${d.emailed ? " and emailed" : ""}`);
    } catch {
      toast.error("Receipt failed");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setCreated(null);
    setForm({ client: "", phone: "", email: "", items: "", amount: "", words: "", method: "Cash", balance: "", note: "", area: "", heard: "" });
  };

  if (created) {
    const link = `${window.location.origin}/receipt/${created.no}?k=${created.key}`;
    const shareText = `Your Petal Steps receipt ${created.no} — ${link}`;
    return (
      <div className="rounded-2xl border border-rose-100 bg-white p-6 text-center">
        <p className="text-sm text-stone-500">Receipt created</p>
        <p className="font-display mt-1 text-3xl font-semibold text-rose-600">{created.no}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <a
            href={form.phone ? `https://wa.me/${form.phone.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(shareText)}` : waLink(shareText)}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-[#25D366] px-4 py-2 text-sm font-semibold text-white"
          >
            Send via WhatsApp
          </a>
          <button
            onClick={() => {
              navigator.clipboard.writeText(link);
              toast.success("Link copied");
            }}
            className="rounded-lg bg-stone-200 px-4 py-2 text-sm font-semibold text-stone-700"
          >
            Copy link
          </button>
          <a href={link} target="_blank" rel="noreferrer" className="rounded-lg bg-stone-200 px-4 py-2 text-sm font-semibold text-stone-700">
            View receipt
          </a>
          <button onClick={reset} className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600">
            New receipt
          </button>
        </div>
        {!form.email && <p className="mt-3 text-xs text-stone-400">No client email given — nothing was emailed.</p>}
      </div>
    );
  }

  return (
    <form onSubmit={create} className="grid gap-3 rounded-2xl border border-rose-100 bg-white p-4 sm:grid-cols-2">
      <h2 className="font-semibold text-stone-800 sm:col-span-2">New receipt</h2>
      <label className="text-xs font-semibold text-stone-500">Received from<input required list="past-clients" value={form.client} onChange={set("client")} className={inputCls} placeholder="Client name" /></label>
      <datalist id="past-clients">
        {Array.from(new Set((aData?.receipts || []).map((r) => String(r.client || "").trim()).filter(Boolean))).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <label className="text-xs font-semibold text-stone-500">Client WhatsApp number{isRepeat && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-600">repeat customer</span>}<input value={form.phone} onChange={set("phone")} className={inputCls} placeholder="e.g. 260971234567" /></label>
      <label className="text-xs font-semibold text-stone-500">Client email (optional — sends a copy)<input type="email" value={form.email} onChange={set("email")} className={inputCls} placeholder="client@example.com" /></label>
      <label className="text-xs font-semibold text-stone-500">Area / city<input value={form.area} onChange={set("area")} className={inputCls} placeholder="e.g. Woodlands, Kitwe, Ndola" /></label>
      <label className="text-xs font-semibold text-stone-500">How did they hear?
        <select value={form.heard} onChange={set("heard")} className={inputCls}>
          <option value="">—</option>
          <option>Facebook</option>
          <option>Instagram</option>
          <option>TikTok</option>
          <option>WhatsApp status</option>
          <option>A friend</option>
          <option>Walk-in / saw the shop</option>
          <option>Other</option>
        </select>
      </label>
      <label className="text-xs font-semibold text-stone-500">Method
        <select value={form.method} onChange={set("method")} className={inputCls}>
          <option>Cash</option>
          <option>Cheque</option>
          <option>Mobile money</option>
          <option>Bank transfer</option>
        </select>
      </label>
      <div className="sm:col-span-2">
        <span className="text-xs font-semibold text-stone-500">Payment for</span>
        <div className="mt-1 flex flex-wrap gap-2">
          <select value={skuPick} onChange={(e) => setSkuPick(e.target.value)} className="min-w-48 flex-1 rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300">
            <option value="">Pick a style to add…</option>
            {products.map((p) => <option key={p.sku} value={p.sku}>{p.name} ({p.sku}) — K{p.price}</option>)}
          </select>
          <select value={sizePick} onChange={(e) => setSizePick(e.target.value)} className="w-24 rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300">
            <option value="">Size</option>
            {Array.from({ length: 11 }, (_, i) => 35 + i).map((s) => <option key={s}>{s}</option>)}
          </select>
          <button type="button" onClick={addItem} className="rounded-lg bg-stone-200 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-300">+ Add</button>
        </div>
        <textarea value={form.items} onChange={set("items")} rows={3} className={`${inputCls} mt-2`} placeholder="e.g. Apricot Floral (18085-33) — EU 35 — K450" />
      </div>
      <label className="text-xs font-semibold text-stone-500">Amount (K)
        <input
          required
          inputMode="numeric"
          value={form.amount}
          onChange={(e) => {
            const amount = e.target.value;
            setForm((f) => ({ ...f, amount, words: amountInWords(parseInt(amount.replace(/[^0-9]/g, ""), 10) || 0) }));
          }}
          className={inputCls}
          placeholder="450"
        />
      </label>
      <label className="text-xs font-semibold text-stone-500">Balance<input value={form.balance} onChange={set("balance")} className={inputCls} placeholder="e.g. K0 or K100" /></label>
      <label className="text-xs font-semibold text-stone-500 sm:col-span-2">Sum of (amount in words)<input value={form.words} onChange={set("words")} className={inputCls} placeholder="Auto-filled from amount" /></label>
      <label className="text-xs font-semibold text-stone-500 sm:col-span-2">Note (optional)<input value={form.note} onChange={set("note")} className={inputCls} placeholder="e.g. deposit paid, balance on collection" /></label>
      <button disabled={saving} className="rounded-lg bg-rose-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40 sm:col-span-2">
        {saving ? "Creating…" : "Create receipt"}
      </button>
      {dialog}
    </form>
  );
}


// Photo field with an optional file upload — the file goes to the shared
// Drive folder via the stock writer and comes back as a public URL that
// fills the input. Keeping the text field lets a /products/… path or any
// URL be used instead.
function PhotoPicker({
  value,
  onChange,
  onUploading,
}: {
  value: string;
  onChange: (url: string) => void;
  onUploading?: (busy: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const setBusy = (v: boolean) => {
    setUploading(v);
    onUploading?.(v);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Pick an image file");
    // Base64 adds ~37% — 3 MB binary stays under Vercel's 4.5 MB function payload limit.
    if (file.size > 3 * 1024 * 1024) return toast.error("Image too large — keep it under 3 MB");
    setBusy(true);
    try {
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("read failed"));
        r.readAsDataURL(file);
      });
      const res = await fetch("/api/admin/upload-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: file.type, data }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok || !d.url) return toast.error(d.error || "Upload failed");
      onChange(String(d.url));
      toast.success("Photo uploaded to Drive");
    } catch {
      toast.error("Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sm:col-span-2">
      <label className="text-xs font-semibold text-stone-500">
        Photo path / URL
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={inputCls}
          placeholder="/products/image1.jpg or https://…"
        />
      </label>
      <div className="mt-2 flex items-center gap-3">
        <label
          className={`cursor-pointer rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 ${uploading ? "pointer-events-none opacity-50" : ""}`}
        >
          {uploading ? "Uploading…" : "Upload image"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            className="hidden"
            disabled={uploading}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {value && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-12 w-12 rounded-lg border border-rose-100 object-cover" />
        )}
      </div>
    </div>
  );
}

function AddStylePanel({ onCreated }: { onCreated: () => void }) {
  const { ask, dialog } = useConfirm();
  const [form, setForm] = useState({
    sku: "",
    name: "",
    color: "",
    price: "",
    cat: "matte" as string,
    img: "",
    desc: "",
  });
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sizes = Object.entries(counts)
      .map(([size, count]) => ({ size: Number(size), count: parseInt(count, 10) || 0 }))
      .filter((s) => s.count > 0);
    const pairs = sizes.reduce((n, s) => n + s.count, 0);
    if (!(await ask({ title: `Add "${form.name.trim() || form.sku.trim()}" to the sheet?`, body: `${form.sku.trim()} · K${form.price.trim()} · ${pairs} pair(s) across ${sizes.length} size(s). It goes live on the shop in ~a minute.`, confirmLabel: "Add style" }))) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/create-product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sizes }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Create failed");
        return;
      }
      toast.success(`${form.name} (${d.model}) added — live on the shop in ~a minute`);
      onCreated();
    } catch {
      toast.error("Create failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-rose-100 bg-white p-5 sm:grid-cols-2">
      <p className="text-sm text-stone-500 sm:col-span-2">
        Add a brand-new style to the sheet. Give it a style code (e.g. the supplier model number),
        then set starting stock per size. It appears on the shop within ~a minute.
      </p>
      <label className="text-xs font-semibold text-stone-500">Style code<input required value={form.sku} onChange={set("sku")} className={inputCls} placeholder="e.g. 18085-33" /></label>
      <label className="text-xs font-semibold text-stone-500">Name<input required value={form.name} onChange={set("name")} className={inputCls} placeholder="e.g. Apricot Floral Heel" /></label>
      <label className="text-xs font-semibold text-stone-500">Colour<input value={form.color} onChange={set("color")} className={inputCls} placeholder="e.g. Apricot" /></label>
      <label className="text-xs font-semibold text-stone-500">Price (K)<input required value={form.price} onChange={set("price")} className={inputCls} placeholder="e.g. 450" /></label>
      <label className="text-xs font-semibold text-stone-500">Category
        <select value={form.cat} onChange={set("cat")} className={inputCls}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>
      <PhotoPicker
        value={form.img}
        onChange={(url) => setForm((f) => ({ ...f, img: url }))}
        onUploading={setPhotoUploading}
      />
      <label className="text-xs font-semibold text-stone-500 sm:col-span-2">Description<textarea value={form.desc} onChange={set("desc")} rows={2} className={inputCls} placeholder="Optional — shown on the product card" /></label>
      <div className="sm:col-span-2">
        <p className="mb-2 text-xs font-semibold text-stone-500">Starting stock per size</p>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 11 }, (_, i) => 35 + i).map((size) => (
            <label key={size} className="flex items-center gap-1 rounded-xl border border-rose-100 bg-rose-50/50 px-2 py-1.5 text-sm">
              <span className="w-10 font-semibold text-stone-700">EU {size}</span>
              <input
                type="number" min={0} max={99}
                value={counts[size] || ""}
                onChange={(e) => setCounts({ ...counts, [size]: e.target.value })}
                placeholder="0"
                className="w-12 rounded-lg border border-stone-200 bg-white px-1.5 py-1 text-center outline-none focus:border-rose-300"
              />
            </label>
          ))}
        </div>
      </div>
      <button disabled={saving || photoUploading} className="rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50 sm:col-span-2">
        {saving ? "Adding…" : photoUploading ? "Photo uploading…" : "Add style"}
      </button>
      {dialog}
    </form>
  );
}

const EU_SIZES = Array.from({ length: 11 }, (_, i) => 35 + i);
const TEMPLATE_HEADER = ["model", "name", "colour", "price", "category", "photo", "description", ...EU_SIZES.map((s) => `EU${s}`)];
const TEMPLATE_ROW = ["18085-33", "Apricot Floral Heel", "Apricot", "450", "matte", "/products/image1.jpg", "", "", "", "", "2", "2", "1", "", "", "", "", ""];

function csvField(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

type CsvItem = {
  sku: string;
  name: string;
  color: string;
  price: string;
  cat: string;
  img: string;
  desc: string;
  sizes: { size: number; count: number }[];
  error?: string;
  done?: boolean;
  serverError?: string;
};

// Header lookup with aliases; size columns match "EU38", "eu38" or bare "38".
function columnMap(header: string[]): Map<string, number> {
  const map = new Map<string, number>();
  header.forEach((h, i) => {
    const key = h.trim().toLowerCase().replace(/^eu\s*/, "");
    if (!map.has(key)) map.set(key, i);
  });
  return map;
}

function csvToItem(row: string[], cols: Map<string, number>): CsvItem {
  const get = (names: string[]) => {
    for (const n of names) {
      const i = cols.get(n);
      if (i !== undefined) return (row[i] || "").trim();
    }
    return "";
  };
  const item: CsvItem = {
    sku: get(["model", "sku", "code", "style"]),
    name: get(["name", "title"]),
    color: get(["colour", "color"]),
    price: get(["price", "k"]),
    cat: get(["category", "cat"]),
    img: get(["photo", "img", "image"]),
    desc: get(["description", "desc"]),
    sizes: EU_SIZES.map((size) => ({
      size,
      count: Math.max(0, parseInt(get([String(size)]), 10) || 0),
    })).filter((s) => s.count > 0),
  };
  // Same rules the server enforces, so bad rows are flagged before upload.
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/.test(item.sku)) {
    item.error = "bad style code";
  } else if (!item.name) {
    item.error = "name required";
  } else if (!/^\d{1,7}$/.test(item.price) || !(parseInt(item.price, 10) > 0)) {
    item.error = "price must be a positive whole number";
  } else if (item.sizes.length === 0) {
    item.error = "no stock in any EU35–45 column";
  }
  return item;
}

const BATCH_SIZE = 200; // matches MAX_ITEMS on /api/admin/create-products

function BulkImport({ onDone }: { onDone: () => void }) {
  const { ask, dialog } = useConfirm();
  const [items, setItems] = useState<CsvItem[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<{ model: string; ok: boolean; error?: string }[] | null>(null);

  const downloadTemplate = () => {
    const csv = [TEMPLATE_HEADER, TEMPLATE_ROW].map((r) => r.map(csvField).join(",")).join("\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "petalsteps-stock-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFileName(file.name);
    setResults(null);
    const rows = parseCsv(await file.text());
    if (rows.length < 2) {
      toast.error("No data rows — need a header row plus at least one style");
      setItems(null);
      return;
    }
    const cols = columnMap(rows[0]);
    if (![..."model,sku,code,style".split(",")].some((n) => cols.has(n)) || !cols.has("name") && !cols.has("title")) {
      toast.error("Header row needs at least a model and a name column");
      setItems(null);
      return;
    }
    const parsed = rows.slice(1).map((r) => csvToItem(r, cols));
    // A second row with the same code would always lose to the first — the
    // writer creates one then rejects the rest as "model already exists".
    const seen = new Set<string>();
    parsed.forEach((it) => {
      if (it.error) return;
      if (seen.has(it.sku)) it.error = "duplicate style code in file";
      seen.add(it.sku);
    });
    setItems(parsed);
  };

  const importItems = async () => {
    if (!items) return;
    // Only rows that haven't succeeded — retrying a created model just
    // earns a "model already exists" rejection.
    const pendingIdx = items
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => !it.error && !it.done)
      .map(({ i }) => i);
    if (pendingIdx.length === 0) return;
    if (!(await ask({ title: `Import ${pendingIdx.length} style${pendingIdx.length === 1 ? "" : "s"} to the sheet?`, body: "Each row is written as a new style. Rows that already exist are rejected — re-imports are safe.", confirmLabel: "Import" }))) return;
    setImporting(true);
    setProgress(0);
    // Track rows by position, not model code (duplicates share a code), and
    // apply each batch's results immediately so a later failure can't drop
    // rows that already landed on the sheet.
    let current = [...items];
    let added = 0;
    let failed = 0;
    let aborted = false;
    try {
      // The API caps at 200 items per request — chunk bigger files.
      for (let off = 0; off < pendingIdx.length; off += BATCH_SIZE) {
        const batchIdx = pendingIdx.slice(off, off + BATCH_SIZE);
        const res = await fetch("/api/admin/create-products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: batchIdx.map((i) => current[i]) }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.ok) {
          toast.error(d.error || "Import failed");
          aborted = true;
          break;
        }
        const batchResults: { model: string; ok: boolean; error?: string }[] = d.results || [];
        // results[i] answers items[i] — zip by position, never by model.
        batchResults.forEach((r, pos) => {
          const rowIdx = batchIdx[pos];
          if (rowIdx === undefined) return;
          current[rowIdx] = r.ok
            ? { ...current[rowIdx], done: true, serverError: undefined }
            : { ...current[rowIdx], serverError: r.error };
          if (r.ok) added++;
          else failed++;
        });
        setItems([...current]);
        setResults((prev) => [...(prev || []), ...batchResults]);
        setProgress(Math.min(off + BATCH_SIZE, pendingIdx.length));
      }
      const left = current.filter((i) => !i.error && !i.done).length;
      if (!aborted && failed === 0) {
        toast.success(`${added} styles added — live on the shop in ~a minute`);
        if (left === 0) {
          setItems(null);
          onDone();
        }
      } else if (!aborted) {
        toast.error(`${added} added, ${failed} failed — see below`);
      }
    } catch {
      toast.error("Import failed");
      setItems([...current]);
    } finally {
      setImporting(false);
    }
  };

  const valid = items?.filter((i) => !i.error && !i.done).length ?? 0;
  const pg = usePager(items || [], 10);

  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-5">
      <p className="text-sm font-semibold text-stone-700">Bulk import from CSV</p>
      <p className="mt-1 text-sm text-stone-500">
        Adding a whole delivery? Fill the template in Google Sheets or Excel
        (File → Download → CSV) and upload it here — one row per style.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={downloadTemplate}
          className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
        >
          Download template
        </button>
        <label className="cursor-pointer rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50">
          Choose CSV…
          <input type="file" accept=".csv,text/csv" onChange={onFile} className="hidden" />
        </label>
        {fileName && <span className="text-xs text-stone-400">{fileName}</span>}
      </div>
      {items && items.length > 0 && (
        <div className="mt-4">
          <div className="rounded-xl border border-stone-100">
            <div className="overflow-x-auto">
            <table className="min-w-[640px] w-full text-left text-xs">
              <thead className="bg-stone-50 text-stone-500">
                <tr>
                  <th className="px-3 py-2">Style code</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Price</th>
                  <th className="px-3 py-2">Pairs</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.map((it, i) => (
                  <tr key={i} className="border-t border-stone-100">
                    <td className="px-3 py-2 font-mono">{it.sku || "—"}</td>
                    <td className="px-3 py-2">{it.name || "—"}</td>
                    <td className="px-3 py-2">{it.price ? `K${it.price}` : "—"}</td>
                    <td className="px-3 py-2">{it.sizes.reduce((n, s) => n + s.count, 0)}</td>
                    <td
                      className={`px-3 py-2 ${
                        it.done ? "text-emerald-600" : it.error || it.serverError ? "text-red-600" : "text-stone-500"
                      }`}
                    >
                      {it.done ? "added" : it.error || it.serverError || "ready"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
          <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
          <button
            type="button"
            disabled={importing || valid === 0}
            onClick={importItems}
            className="mt-3 rounded-xl bg-rose-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
          >
            {importing
              ? `Importing ${progress}/${items.filter((i) => !i.error && !i.done).length}…`
              : `Import ${valid} style${valid === 1 ? "" : "s"}`}
          </button>
          {valid < items.filter((i) => !i.done).length && (
            <p className="mt-2 text-xs text-stone-400">{items.filter((i) => !i.done).length - valid} row(s) skipped — fix them in the CSV and re-upload.</p>
          )}
        </div>
      )}
      {results && (
        <ul className="mt-3 space-y-1 text-xs">
          {results.map((r, i) => (
            <li key={i} className={r.ok ? "text-emerald-600" : "text-red-600"}>
              {r.model}: {r.ok ? "added" : r.error}
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </div>
  );
}

function EditForm({
  product,
  onSaved,
  onCancel,
  onDirty,
}: {
  product: Product;
  onSaved: (fields: Partial<Product>) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const { ask, dialog } = useConfirm();
  const [form, setForm] = useState({
    name: product.name,
    color: product.color,
    price: String(product.price),
    cat: product.cat,
    img: product.img,
    desc: product.desc,
  });
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    const price = form.price.trim();
    if (!name) {
      toast.error("Name can't be empty");
      return;
    }
    if (!(parseInt(price.replace(/[^0-9]/g, ""), 10) > 0)) {
      toast.error("Price must be a positive number");
      return;
    }
    if (!(await ask({ title: `Save changes to ${product.name}?`, body: "Updates the live catalogue — shoppers see it within ~a minute.", confirmLabel: "Save" }))) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: product.sku,
          name: form.name.trim(),
          color: form.color.trim(),
          price: form.price.trim(),
          cat: form.cat,
          img: form.img.trim(),
          desc: form.desc.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Save failed");
        return;
      }
      onSaved({
        name: form.name.trim(),
        color: form.color.trim(),
        price: parseInt(form.price.replace(/[^0-9]/g, ""), 10) || product.price,
        cat: form.cat as Product["cat"],
        img: form.img.trim(),
        desc: form.desc.trim(),
      });
      toast.success(`${form.name.trim() || product.sku} saved`);
    } catch {
      toast.error("Save failed");
    } finally {
      setSaving(false);
    }
  };

  // Report dirtiness up so the parent's guarded exits (Close, Edit-other,
  // tab switch) can confirm before unmounting us. Cleanup resets the flag.
  const dirty =
    form.name !== product.name || form.color !== product.color ||
    form.price !== String(product.price) || form.cat !== product.cat ||
    form.img !== product.img || form.desc !== product.desc;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const input =
    "w-full rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";
  return (
    <form onSubmit={save} className="mt-3 grid gap-2 rounded-xl border border-rose-100 bg-rose-50/50 p-3 sm:grid-cols-2">
      <label className="text-xs font-semibold text-stone-500">
        Name
        <input value={form.name} onChange={set("name")} className={input} required />
      </label>
      <label className="text-xs font-semibold text-stone-500">
        Colour
        <input value={form.color} onChange={set("color")} className={input} />
      </label>
      <label className="text-xs font-semibold text-stone-500">
        Price (ZMW)
        <input value={form.price} onChange={set("price")} className={input} inputMode="numeric" required />
      </label>
      <label className="text-xs font-semibold text-stone-500">
        Category
        <select value={form.cat} onChange={set("cat")} className={input}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>
      <PhotoPicker
        value={form.img}
        onChange={(url) => setForm((f) => ({ ...f, img: url }))}
        onUploading={setPhotoUploading}
      />
      <label className="text-xs font-semibold text-stone-500 sm:col-span-2">
        Description
        <textarea value={form.desc} onChange={set("desc")} rows={2} className={input} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button
          disabled={saving || photoUploading}
          className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40"
        >
          {saving ? "Saving…" : photoUploading ? "Photo uploading…" : "Save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg bg-stone-200 px-4 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-300"
        >
          Cancel
        </button>
      </div>
      {dialog}
    </form>
  );
}


function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold text-stone-800">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-400">{hint}</p>}
    </div>
  );
}

function DashboardPanel({ products, analytics, go }: {
  products: Product[];
  analytics: ReturnType<typeof useAnalytics>;
  go: (v: "dashboard" | "stock" | "analytics" | "reports" | "add" | "list" | "activity" | "compliance" | "leads" | "assistant") => void | Promise<void>;
}) {
  const { data, loading, reload } = analytics;
  const [days, setDays] = useState(1);
  const from = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const rangeLabel = days === 1 ? "today" : `last ${days} days`;
  const log = data?.log || [];
  const logOk = data ? data.logSupported === true : false;
  const net = netLogRows(log);
  const soldR = net.reduce((a, { r, kind, sign }) => (kind === "sold" && dayOf(r.ts) >= from ? a + sign : a), 0);
  const tapsR = log.filter((r) => r.action === "interest" && dayOf(r.ts) >= from).length;
  // Same rule as Analytics: revenue = net pairs sold × sale price. Receipts
  // are optional documents for the same sales — counting both double-counts.
  const priceBySku = new Map(products.map((p) => [p.sku, p.price]));
  const revR = net.reduce((a, { r, kind, sign }) =>
    kind === "sold" && dayOf(r.ts) >= from ? a + sign * salePrice(r, priceBySku) : a, 0);
  const lowStock = products.filter((p) => totalPairs(p) > 0 && totalPairs(p) <= 5);
  // Dead stock only makes sense when the log read actually succeeded —
  // a failed read would mark every stocked style as dead.
  const soldModels = new Set(log.filter((r) => r.action === "sold").map((r) => r.model));
  const deadStock = data && data.logSupported !== false
    ? products.filter((p) => totalPairs(p) > 0 && !soldModels.has(p.sku))
    : [];
  const missingEvidence = log.filter((r) =>
    r.action === "sold" && !/receipt/i.test(String(r.note || ""))
  ).length;
  const productBySku = new Map(products.map((p) => [p.sku, p]));
  const unmetDemand = log.filter((r) => {
    if (r.action !== "interest") return false;
    const p = productBySku.get(r.model);
    return !p || !(p.stock[Number(r.size)] || 0);
  }).length;
  const attention = [
    lowStock.length > 0 ? `${lowStock.length} style${lowStock.length === 1 ? "" : "s"} low on stock` : "",
    missingEvidence > 0 ? `${missingEvidence} sale${missingEvidence === 1 ? "" : "s"} missing receipt evidence` : "",
    unmetDemand > 0 ? `${unmetDemand} interest tap${unmetDemand === 1 ? "" : "s"} need stock attention` : "",
    data?.outcomes?.unansweredQuestions ? `${data.outcomes.unansweredQuestions} customer question${data.outcomes.unansweredQuestions === 1 ? "" : "s"} need an answer` : "",
    data && !data.receiptsSupported ? "Receipt analytics need the latest writer" : "",
    data && (data.logSupported === false || data.subsSupported === false) ? "Some sheet reads failed" : "",
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-stone-400">Show</span>
        {[1, 7, 30].map((d) => (
          <button key={d} onClick={() => setDays(d)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${days === d ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"}`}>
            {d === 1 ? "Today" : `${d} days`}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Pairs in stock" value={products.reduce((a, p) => a + totalPairs(p), 0)} hint={`${products.length} styles`} />
        <Kpi label={`Pairs sold — ${rangeLabel}`} value={logOk ? soldR : "—"} hint={logOk ? undefined : "log read failed"} />
        <Kpi label={`Order taps — ${rangeLabel}`} value={logOk ? tapsR : "—"} hint={logOk ? "WhatsApp orders opened" : "log read failed"} />
        <Kpi label={`Est. revenue — ${rangeLabel}`} value={logOk ? `K${revR.toLocaleString()}` : "—"} hint={logOk ? "pairs sold × sale price" : "log read failed"} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Interest → sale" value={data?.outcomes ? `${data.outcomes.interestToSaleRate}%` : "—"} hint="logged taps compared with sales" />
        <Kpi label="Open follow-ups" value={data?.outcomes?.openLeads ?? "—"} hint="leads not converted or closed" />
        <Kpi label="Unanswered questions" value={data?.outcomes?.unansweredQuestions ?? "—"} hint="chat questions needing an FAQ or human answer" />
        <Kpi label="Payment questions" value={data?.outcomes?.paymentQuestions ?? "—"} hint="payment-help demand" />
      </div>
      {data && !data.receiptsSupported && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Receipt analytics need the latest stock_writer.gs redeployed (kind=receipts). Sales and subscriber data still work.
        </p>
      )}
      {data && (data.logSupported === false || data.subsSupported === false) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Some sheet reads failed — figures below may be incomplete. Try Refresh data.
        </p>
      )}
      <section className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-500">Action centre</p>
            <h3 className="mt-1 font-semibold text-stone-800">
              {attention.length ? `${attention.length} item${attention.length === 1 ? "" : "s"} need attention` : "Everything is on track"}
            </h3>
          </div>
          <button onClick={reload} className="rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:border-rose-400">
            Refresh
          </button>
        </div>
        {attention.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {attention.map((item) => (
              <li key={item} className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-sm text-stone-600">
                <span>{item}</span>
                {item.includes("evidence") ? (
                  <button onClick={() => go("compliance")} className="shrink-0 font-semibold text-rose-500">Open →</button>
                ) : item.includes("follow-up") ? (
                  <button onClick={() => go("leads")} className="shrink-0 font-semibold text-rose-500">Open →</button>
                ) : item.includes("question") || item.includes("payment") ? (
                  <button onClick={() => go("assistant")} className="shrink-0 font-semibold text-rose-500">Open →</button>
                ) : item.includes("stock") ? (
                  <button onClick={() => go("stock")} className="shrink-0 font-semibold text-rose-500">Open →</button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-stone-500">No low-stock, evidence, or data-read alerts were detected.</p>
        )}
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-stone-800">Low stock alerts</h3>
            <button onClick={() => go("stock")} className="text-xs font-semibold text-rose-500">Open stock →</button>
          </div>
          {lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-stone-400">Nothing running low — every style has 6+ pairs.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {lowStock.map((p) => (
                <li key={p.sku} className="flex justify-between rounded-lg bg-amber-50 px-3 py-1.5 text-sm">
                  <span className="font-semibold text-stone-700">{p.name} <span className="text-stone-400">({p.sku})</span></span>
                  <span className="font-bold text-amber-600">{totalPairs(p)} left</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-stone-800">Dead stock</h3>
            <button onClick={() => go("analytics")} className="text-xs font-semibold text-rose-500">Analytics →</button>
          </div>
          {loading ? (
            <p className="mt-3 text-sm text-stone-400">Loading…</p>
          ) : !logOk ? (
            <p className="mt-3 text-sm text-stone-400">Couldn't check — the log read failed. Hit Refresh data.</p>
          ) : deadStock.length === 0 ? (
            <p className="mt-3 text-sm text-stone-400">Every stocked style has sold at least once in the log.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {deadStock.map((p) => (
                <li key={p.sku} className="flex justify-between rounded-lg bg-stone-50 px-3 py-1.5 text-sm">
                  <span className="font-semibold text-stone-700">{p.name} <span className="text-stone-400">({p.sku})</span></span>
                  <span className="text-stone-400">no sales logged</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(["stock", "analytics", "add", "list", "activity"] as const).map((v) => (
          <button key={v} onClick={() => go(v)} className="rounded-full border border-rose-200 bg-white px-4 py-1.5 text-sm font-semibold text-stone-600 hover:border-rose-400">
            {v === "add" ? "add style" : v === "list" ? "mailing list" : v} →
          </button>
        ))}
        <button onClick={reload} className="rounded-full border border-stone-200 bg-white px-4 py-1.5 text-sm font-semibold text-stone-500 hover:border-stone-400">
          Refresh data
        </button>
      </div>
    </div>
  );
}

function Bar({ label, value, max, color = "bg-rose-400" }: { label: string; value: number; max: number; color?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-20 shrink-0 truncate text-stone-500">{label}</span>
      <div className="h-3.5 flex-1 rounded-full bg-stone-100">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} />
      </div>
      <span className="w-10 shrink-0 text-right font-semibold text-stone-700">{value}</span>
    </div>
  );
}

function AnalyticsPanel({ analytics, products, stockLive }: { analytics: ReturnType<typeof useAnalytics>; products: Product[]; stockLive: boolean }) {
  const { data, loading, reload } = analytics;
  const [range, setRange] = useState(14);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-rose-100 bg-white p-6 text-center">
        <p className="text-sm text-stone-400">{loading ? "Loading analytics…" : "Could not load analytics — check the writer deployment."}</p>
        {!loading && <button onClick={reload} className="mt-3 rounded-lg bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white">Retry</button>}
      </div>
    );
  }
  const from = new Date(Date.now() - (range - 1) * 864e5).toISOString().slice(0, 10);
  // Net over the FULL log, then cut to range — an undo inside the range can
  // still find its original outside it (both drop out) instead of reading as
  // a negative sale. Computed once for all three summaries below.
  const net = netLogRows(data.log).filter(({ r }) => dayOf(r.ts) >= from);
  const receipts = data.receipts.filter((r) => dayOf(r.date || "") >= from);
  const subs = data.subscribers.filter((s) => dayOf(s.ts) >= from);

  // Revenue = net pairs sold × sale price (recorded in the log note, else the
  // current list price). Receipts are optional documents for the same sales,
  // so they stay out of this total (they feed payment mix + paid count).
  const priceBySku = new Map(products.map((p) => [p.sku, p.price]));
  const perDay = new Map<string, { sold: number; taps: number; rev: number }>();
  net.forEach(({ r, kind, sign }) => {
    const d = dayOf(r.ts);
    const e = perDay.get(d) || { sold: 0, taps: 0, rev: 0 };
    if (kind === "sold") {
      e.sold += sign;
      e.rev += sign * salePrice(r, priceBySku);
    }
    if (kind === "interest") e.taps += 1;
    perDay.set(d, e);
  });
  const days = Array.from({ length: range }, (_, i) => {
    const d = new Date(Date.now() - (range - 1 - i) * 864e5).toISOString().slice(0, 10);
    return { d, ...(perDay.get(d) || { sold: 0, taps: 0, rev: 0 }) };
  });
  const maxDay = Math.max(1, ...days.map((x) => Math.max(x.sold, x.taps)));
  const maxRev = Math.max(1, ...days.map((x) => x.rev));
  const totalRev = days.reduce((a, x) => a + x.rev, 0);

  // Funnel: order taps → logged sales. Receipts sit beside it as an
  // independent count — they aren't linked to stock sales (one receipt can
  // cover several pairs, or none), so they don't form a conversion stage.
  const tapsTotal = net.reduce((a, { kind }) => a + (kind === "interest" ? 1 : 0), 0);
  const soldTotal = net.reduce((a, { kind, sign }) => a + (kind === "sold" ? sign : 0), 0);
  const paidTotal = receipts.length;

  const soldByModel = new Map<string, number>();
  const tapsByModel = new Map<string, number>();
  net.forEach(({ r, kind, sign }) => {
    if (kind === "sold") soldByModel.set(r.model, (soldByModel.get(r.model) || 0) + sign);
    if (kind === "interest") tapsByModel.set(r.model, (tapsByModel.get(r.model) || 0) + 1);
  });
  const topModels = Array.from(new Set([...soldByModel.keys(), ...tapsByModel.keys()]))
    .map((m) => ({ m, sold: soldByModel.get(m) || 0, taps: tapsByModel.get(m) || 0 }))
    .sort((a, b) => b.sold - a.sold || b.taps - a.taps);

  // Sell-through per style: sold in range ÷ (sold + stock on hand now).
  // Only meaningful against LIVE sheet stock — the fallback catalogue has no
  // stock for sheet-created styles and would fake 100% sell-outs. SKUs missing
  // from the map are skipped rather than treated as zero stock.
  const stockBySku = new Map(products.map((p) => [p.sku, totalPairs(p)]));
  const productBySku = new Map(products.map((p) => [p.sku, p]));
  const sellThrough = !stockLive ? [] : Array.from(soldByModel.entries())
    .filter(([m, sold]) => sold > 0 && stockBySku.has(m))
    .map(([m, sold]) => ({ m, sold, pct: Math.round((sold / Math.max(1, sold + stockBySku.get(m)!)) * 100) }))
    .sort((a, b) => b.pct - a.pct || b.sold - a.sold)
    .slice(0, 12);
  const maxSell = Math.max(1, ...sellThrough.map((x) => x.pct));

  const sizeDemand = new Map<number, number>();
  net.forEach(({ r, kind, sign }) => {
    const s = parseInt(r.size, 10);
    if (!(s >= 35 && s <= 45)) return;
    if (kind === "sold" || kind === "interest") sizeDemand.set(s, (sizeDemand.get(s) || 0) + sign);
  });
  const maxSize = Math.max(1, ...sizeDemand.values());

  const payMix = new Map<string, number>();
  receipts.forEach((r) => {
    const m = String(r.method || "—");
    payMix.set(m, (payMix.get(m) || 0) + (parseInt(String(r.amount).replace(/[^0-9]/g, ""), 10) || 0));
  });
  const maxPay = Math.max(1, ...payMix.values());

  // Repeat customers count across ALL receipts (a repeat buyer's first
  // purchase may predate the selected range); only those with a purchase
  // inside the range are listed, so out-of-range-only buyers don't appear.
  const byPhone = new Map<string, { name: string; count: number; inRange: boolean; total: number }>();
  data.receipts.forEach((r) => {
    const ph = String(r.phone || "").replace(/[^0-9+]/g, "");
    if (!ph) return;
    const e = byPhone.get(ph) || { name: String(r.client || ""), count: 0, inRange: false, total: 0 };
    e.count += 1;
    if (dayOf(r.date || "") >= from) {
      e.inRange = true;
      e.total += parseInt(String(r.amount).replace(/[^0-9]/g, ""), 10) || 0;
    }
    byPhone.set(ph, e);
  });
  const repeaters = Array.from(byPhone.entries()).filter(([, v]) => v.count > 1 && v.inRange).sort((a, b) => b[1].total - a[1].total);

  const heardMix = new Map<string, number>();
  const tapsArea = new Map<string, number>();
  net.forEach(({ r }) => {
    const note = String(r.note || "");
    // Notes are built as `qty N · via X · in Y [· for NAME · tel PHONE]` — each
    // segment stops at the next `·` so a later segment can't bleed into the capture.
    const h = /(?:^| · )via ([^·]+?)\s*(?:·|$)/i.exec(note);
    if (h) heardMix.set(h[1].trim(), (heardMix.get(h[1].trim()) || 0) + 1);
    const loc = / · in ([^·]+?)\s*(?:·|$)/.exec(note);
    if (loc) tapsArea.set(loc[1].trim(), (tapsArea.get(loc[1].trim()) || 0) + 1);
  });
  receipts.forEach((r) => {
    const h = String(r.heard || "").trim();
    if (h) heardMix.set(h, (heardMix.get(h) || 0) + 1);
  });
  const maxHeard = Math.max(1, ...heardMix.values());

  const areaMix = new Map<string, number>();
  receipts.forEach((r) => {
    const a = String(r.area || "").trim();
    if (a) areaMix.set(a, (areaMix.get(a) || 0) + 1);
  });
  const maxArea = Math.max(1, ...areaMix.values());
  const maxTapsArea = Math.max(1, ...tapsArea.values());

  const subsByDay = new Map<string, number>();
  subs.forEach((s) => subsByDay.set(dayOf(s.ts), (subsByDay.get(dayOf(s.ts)) || 0) + 1));
  const maxSubs = Math.max(1, ...subsByDay.values());

  const weekFrom = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const weekNet = netLogRows(data.log).filter(({ r }) => dayOf(r.ts) >= weekFrom);
  const weekSold = weekNet.reduce((sum, { kind, sign }) => sum + (kind === "sold" ? sign : 0), 0);
  const weekTaps = weekNet.filter(({ kind }) => kind === "interest").length;
  const weekRestocks = weekNet.filter(({ kind }) => kind === "restock").length;
  const weekFollowups = weekNet.filter(({ kind }) => kind === "lead_followup").length;
  const weekRevenue = weekNet.reduce((sum, { r, kind, sign }) => sum + (kind === "sold" ? sign * salePrice(r, priceBySku) : 0), 0);
  const weekModels = new Map<string, number>();
  const weekChannels = new Map<string, number>();
  weekNet.forEach(({ r, kind, sign }) => {
    if (kind === "sold") weekModels.set(r.model, (weekModels.get(r.model) || 0) + sign);
    if (kind !== "interest") return;
    const match = /(?:^| · )via ([^·]+?)\s*(?:·|$)/i.exec(String(r.note || ""));
    const channel = match?.[1]?.trim() || "Unspecified";
    weekChannels.set(channel, (weekChannels.get(channel) || 0) + 1);
  });
  const weekTopModel = Array.from(weekModels.entries()).sort((a, b) => b[1] - a[1])[0];
  const weekTopChannel = Array.from(weekChannels.entries()).sort((a, b) => b[1] - a[1])[0];
  const weeklyPrompts = [
    weekSold === 0 && weekTaps > 0 ? "Review open demand: interest did not become a logged sale." : "",
    (data.outcomes?.openLeads || 0) > 0 ? `${data.outcomes?.openLeads} open lead${data.outcomes?.openLeads === 1 ? "" : "s"} need human follow-up.` : "",
    weekRestocks > weekSold ? "Restocking exceeded sales; check slow-moving sizes before the next buy." : "",
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold text-stone-800">Analytics</h2>
        {[7, 14, 30].map((d) => (
          <button key={d} onClick={() => setRange(d)} className={`rounded-full px-3 py-1 text-xs font-semibold ${range === d ? "bg-rose-500 text-white" : "bg-stone-100 text-stone-600"}`}>
            {d}d
          </button>
        ))}
        <button onClick={reload} className="ml-auto rounded-lg border border-stone-200 px-3 py-1 text-xs font-semibold text-stone-500">Refresh</button>
        <button
          onClick={async () => {
            setSnapshotLoading(true);
            try {
              const response = await fetch(`/api/admin/analytics/snapshot?days=${range}`, { cache: "no-store" });
              const data = await response.json();
              if (!response.ok || !data.ok) throw new Error(data.error || "Snapshot unavailable");
              const blob = new Blob([JSON.stringify(data.snapshot, null, 2)], { type: "application/json" });
              const link = document.createElement("a");
              link.href = URL.createObjectURL(blob);
              link.download = `petal-steps-analytics-${range}d.json`;
              link.click();
              URL.revokeObjectURL(link.href);
            } catch {
              toast.error("Could not create analytics snapshot");
            } finally {
              setSnapshotLoading(false);
            }
          }}
          className="rounded-lg border border-violet-200 px-3 py-1 text-xs font-semibold text-violet-600 disabled:opacity-50"
          disabled={snapshotLoading}
        >
          {snapshotLoading ? "Preparing…" : "Export data snapshot"}
        </button>
      </div>
      <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-stone-800">Weekly review</h3>
            <p className="text-xs text-stone-500">{weekFrom} → {dayOf(new Date())} · Sheet-backed, read-only</p>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-violet-700">What changed</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Sold", weekSold],
            ["Order taps", weekTaps],
            ["Restocks", weekRestocks],
            ["Follow-ups", weekFollowups],
            ["Revenue", `K${weekRevenue.toLocaleString()}`],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl bg-white px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-stone-400">{label}</p>
              <p className="mt-1 text-lg font-semibold text-stone-800">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 text-sm text-stone-600 sm:grid-cols-2">
          <p>{weekTopModel ? <>Top sold style: <strong className="text-stone-800">{weekTopModel[0]}</strong> ({weekTopModel[1]} pairs).</> : "No net sales were logged this week."}</p>
          <p>{weekTopChannel ? <>Top referral channel: <strong className="text-stone-800">{weekTopChannel[0]}</strong> ({weekTopChannel[1]} taps).</> : "No referral channel was recorded this week."}</p>
        </div>
        {weeklyPrompts.length > 0 && (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <strong>Review next:</strong> {weeklyPrompts.join(" ")}
          </div>
        )}
      </div>
      {!data.receiptsSupported && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Receipt revenue/mix/areas need the latest stock_writer.gs redeployed (kind=receipts). Log + subscriber analytics work now.
        </p>
      )}
      {(data.logSupported === false || data.subsSupported === false) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          Some sheet reads failed — figures below may be incomplete. Try Refresh.
        </p>
      )}
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-stone-800">Sales trend — sold vs order taps per day {totalRev > 0 && <span className="font-normal text-stone-400">· K{totalRev.toLocaleString()} revenue</span>}</h3>
          <button onClick={() => downloadCsv(`petal-daily-${range}d.csv`, ["date", "sold", "order taps", "revenue K"], days.map((x) => [x.d, x.sold, x.taps, x.rev]))} className="text-xs font-semibold text-rose-500">Export CSV</button>
        </div>
        <div className="mt-3 space-y-1">
          {days.map((x) => (
            <div key={x.d} className="flex items-center gap-2 text-xs">
              <span className="w-16 shrink-0 text-stone-400">{x.d.slice(5)}</span>
              <div className="flex h-4 flex-1 gap-0.5">
                <div className="rounded bg-rose-400" style={{ width: `${(x.sold / maxDay) * 40}%` }} title={`${x.sold} sold`} />
                <div className="rounded bg-stone-300" style={{ width: `${(x.taps / maxDay) * 40}%` }} title={`${x.taps} taps`} />
                <div className="rounded bg-emerald-400" style={{ width: `${(x.rev / maxRev) * 20}%` }} title={`K${x.rev} revenue`} />
              </div>
              <span className="w-24 shrink-0 text-right text-stone-500">{x.sold} / {x.taps}{x.rev ? ` · K${x.rev}` : ""}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-400"><span className="inline-block h-2 w-2 rounded bg-rose-400" /> sold · <span className="inline-block h-2 w-2 rounded bg-stone-300" /> order taps · <span className="inline-block h-2 w-2 rounded bg-emerald-400" /> revenue (own scale)</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h3 className="font-semibold text-stone-800">Demand funnel — taps → sales</h3>
          <div className="mt-3 space-y-2">
            {[
              { label: "Order taps", n: tapsTotal, pct: 100 },
              { label: "Sales logged", n: soldTotal, pct: tapsTotal ? Math.round((soldTotal / tapsTotal) * 100) : 0 },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-3 text-sm">
                <span className="w-28 shrink-0 text-stone-500">{s.label}</span>
                <div className="h-5 flex-1 rounded bg-stone-100">
                  <div className="h-5 rounded bg-rose-400" style={{ width: `${Math.min(100, s.pct)}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right font-semibold text-stone-700">{s.n} <span className="font-normal text-stone-400">{s.pct}%</span></span>
              </div>
            ))}
            <div className="flex items-center gap-3 text-sm">
              <span className="w-28 shrink-0 text-stone-500">Receipts written</span>
              <div className="h-5 flex-1 rounded bg-stone-100">
                <div className="h-5 rounded bg-emerald-400" style={{ width: `${Math.min(100, (paidTotal / Math.max(1, tapsTotal)) * 100)}%` }} />
              </div>
              <span className="w-16 shrink-0 text-right font-semibold text-stone-700">{paidTotal} <span className="font-normal text-stone-400">K{totalRev.toLocaleString()}</span></span>
            </div>
          </div>
          <p className="mt-2 text-xs text-stone-400">Sales as % of taps. Receipts are written independently of stock sales (one receipt can cover several pairs), so they're counted separately — see leads for open demand.</p>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h3 className="font-semibold text-stone-800">Sell-through — % of stock sold</h3>
          <div className="mt-3 space-y-1">
            {sellThrough.map((x) => {
              const p = productBySku.get(x.m);
              return <Bar key={x.m} label={p ? `${p.name} · ${p.color}` : x.m} value={x.pct} max={maxSell} color="bg-emerald-400" />;
            })}
            {!sellThrough.length && <p className="text-sm text-stone-400">{stockLive ? "No sales in range" : "Needs live stock — catalogue is on fallback"}</p>}
          </div>
          <p className="mt-2 text-xs text-stone-400">sold ÷ (sold + stock on hand) in range — high % styles are selling out.</p>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <TopModelsTable rows={topModels} range={range} products={products} />
        <div className="space-y-3">
          <div className="rounded-2xl border border-rose-100 bg-white p-4">
            <h3 className="font-semibold text-stone-800">Size demand (sold + taps)</h3>
            <div className="mt-3 space-y-1">
              {Array.from({ length: 11 }, (_, i) => 35 + i).map((s) => (
                <Bar key={s} label={`EU ${s}`} value={sizeDemand.get(s) || 0} max={maxSize} />
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-rose-100 bg-white p-4">
            <h3 className="font-semibold text-stone-800">Subscriber growth ({data.subscribers.length} total)</h3>
            <div className="mt-3 space-y-1">
              {Array.from(subsByDay.entries()).sort().map(([d, n]) => (
                <Bar key={d} label={d.slice(5)} value={n} max={maxSubs} color="bg-emerald-400" />
              ))}
              {!subsByDay.size && <p className="text-sm text-stone-400">No signups in range</p>}
            </div>
          </div>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h3 className="font-semibold text-stone-800">Payment mix (K)</h3>
          <div className="mt-3 space-y-1">
            {Array.from(payMix.entries()).sort((a, b) => b[1] - a[1]).map(([m, v]) => (
              <Bar key={m} label={m} value={v} max={maxPay} color="bg-violet-400" />
            ))}
            {!payMix.size && <p className="text-sm text-stone-400">No receipts in range</p>}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h3 className="font-semibold text-stone-800">Referral source</h3>
          <div className="mt-3 space-y-1">
            {Array.from(heardMix.entries()).sort((a, b) => b[1] - a[1]).map(([h, n]) => (
              <Bar key={h} label={h} value={n} max={maxHeard} color="bg-sky-400" />
            ))}
            {!heardMix.size && <p className="text-sm text-stone-400">None captured yet — appears once clients pick a source at checkout</p>}
          </div>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h3 className="font-semibold text-stone-800">Areas</h3>
          <p className="mt-0.5 text-xs text-stone-400">Where clients order from — paid sales (receipts) and interest taps (checkout location)</p>
          <div className="mt-3 space-y-1">
            {Array.from(areaMix.entries()).sort((a, b) => b[1] - a[1]).map(([a, n]) => (
              <Bar key={a} label={`${a} · sold`} value={n} max={maxArea} color="bg-amber-400" />
            ))}
            {Array.from(tapsArea.entries()).sort((a, b) => b[1] - a[1]).map(([a, n]) => (
              <Bar key={`t-${a}`} label={`${a} · taps`} value={n} max={maxTapsArea} color="bg-rose-400" />
            ))}
            {!areaMix.size && !tapsArea.size && <p className="text-sm text-stone-400">Fill the Area field on receipts — checkout locations join automatically</p>}
          </div>
        </div>
      </div>
      <RepeatersTable repeaters={repeaters} />
    </div>
  );
}

function TopModelsTable({ rows, range, products }: { rows: { m: string; sold: number; taps: number }[]; range: number; products: Product[] }) {
  const pg = usePager(rows, 10);
  const bySku = new Map(products.map((p) => [p.sku, p]));
  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-stone-800">Top models — sold vs interest</h3>
        <button onClick={() => downloadCsv(`petal-models-${range}d.csv`, ["model", "name", "colour", "sold", "order taps"], rows.map((t) => { const p = bySku.get(t.m); return [t.m, p?.name || "", p?.color || "", t.sold, t.taps]; }))} className="text-xs font-semibold text-rose-500">CSV</button>
      </div>
      <div className="overflow-x-auto">
      <table className="min-w-[460px] mt-3 w-full text-sm">
        <tbody>
          {pg.slice.map((t) => (
            <tr key={t.m} className="border-t border-rose-50">
              <td className="py-1.5 font-semibold text-stone-700">{(() => { const p = bySku.get(t.m); return p ? `${p.name} · ${p.color}` : t.m; })()} <span className="font-normal text-xs text-stone-400">{t.m}</span></td>
              <td className="py-1.5 text-right">{t.sold}</td>
              <td className="py-1.5 text-right text-stone-400">{t.taps}</td>
            </tr>
          ))}
          {!rows.length && <tr><td className="py-4 text-center text-stone-400">No activity in range</td></tr>}
        </tbody>
      </table>
      </div>
      <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
    </div>
  );
}

function RepeatersTable({ repeaters }: { repeaters: [string, { name: string; count: number; total: number }][] }) {
  const pg = usePager(repeaters, 10);
  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-stone-800">Repeat customers ({repeaters.length})</h3>
        <button onClick={() => downloadCsv("petal-repeat-customers.csv", ["phone", "name", "receipts", "total K"], repeaters.map(([ph, v]) => [ph, v.name, v.count, v.total]))} className="text-xs font-semibold text-rose-500">CSV</button>
      </div>
      <div className="overflow-x-auto">
      <table className="min-w-[480px] mt-3 w-full text-sm">
        <tbody>
          {pg.slice.map(([ph, v]) => (
            <tr key={ph} className="border-t border-rose-50">
              <td className="py-1.5 font-semibold text-stone-700">{v.name}</td>
              <td className="py-1.5 text-stone-400">{ph}</td>
              <td className="py-1.5 text-right">{v.count} receipts</td>
              <td className="py-1.5 text-right font-semibold">K{v.total}</td>
            </tr>
          ))}
          {!repeaters.length && <tr><td className="py-4 text-center text-stone-400">No repeat customers yet (matched by phone)</td></tr>}
        </tbody>
      </table>
      </div>
      <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
    </div>
  );
}

type LeadEvent = { type: string; ts: string; status?: string; consented?: boolean };
type Lead = { model: string; size: string; taps: number; lastTs: string; who?: string; phone?: string; status?: string; followupTs?: string; history?: LeadEvent[] };

// Order taps that never became a sale — unfilled demand to follow up on
// or restock. Matches each lead to its product for name + stock status.
function LeadsPanel({ products }: { products: Product[] }) {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [show, setShow] = useState<"all" | "stocked" | "restock">("all");
  const [status, setStatus] = useState<"all" | "open" | "contacted" | "waiting" | "converted" | "closed">("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");

  const load = async () => {
    setState("loading");
    try {
      const res = await fetch("/api/admin/leads", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setState("failed");
        return;
      }
      const list = (data.leads || []) as Lead[];
      list.sort((a, b) => b.taps - a.taps || String(b.lastTs).localeCompare(String(a.lastTs)));
      setLeads(list);
      setState("ready");
    } catch {
      setState("failed");
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const productBySku = useMemo(() => new Map(products.map((p) => [p.sku, p])), [products]);
  const rows = leads.map((l) => {
    const p = productBySku.get(l.model);
    const s = parseInt(l.size, 10);
    return { l, p, inStock: p ? (p.stock[s] || 0) > 0 : false };
  });
  const query = search.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (show !== "all" && (show === "stocked" ? !r.inStock : r.inStock)) return false;
    if (status !== "all" && (r.l.status || "open") !== status) return false;
    return !query || [r.l.model, r.l.size, r.l.who, r.l.phone, r.p?.name, r.p?.color]
      .some((value) => String(value || "").toLowerCase().includes(query));
  });
  const pg = usePager(shown, 15);

  // Goes through /api/admin/send-update: Cloud API send when Meta is wired
  // up, else the same message opens in your own WhatsApp.
  const textLead = async (r: { l: Lead; p?: Product; inStock: boolean }) => {
    const message =
      `Hi${r.l.who ? ` ${r.l.who}` : ""}! This is Petal Steps by Thandiwe Mwaba — you asked about the ${r.p?.name || "heels"} in EU ${r.l.size}. ` +
      (r.inStock
        ? "It's in stock, can I set it aside for you?"
        : "It's out of stock right now — should I let you know as soon as it's back?");
    try {
      const res = await fetch("/api/admin/send-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: r.l.phone, message }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Couldn't send");
        return;
      }
      if (d.mode === "sent") toast.success(`Sent to ${r.l.who || r.l.phone} via WhatsApp`);
      else {
        if (d.warn) toast.info(`WhatsApp API: ${d.warn} — opening your WhatsApp instead`);
        window.open(d.link, "_blank");
      }
      await fetch("/api/admin/leads/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: r.l.model, size: Number(r.l.size), status: "contacted", note: "follow-up sent" }),
      });
      setLeads((current) => current.map((lead) =>
        lead.model === r.l.model && String(lead.size) === String(r.l.size)
          ? { ...lead, status: "contacted", followupTs: new Date().toISOString() }
          : lead
      ));
    } catch {
      toast.error("Couldn't send");
    }
  };

  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-semibold text-stone-800">Order taps without a sale</h2>
        {state === "ready" && (
          <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-600">
            {shown.length} open {shown.length === 1 ? "lead" : "leads"}
          </span>
        )}
        {(["all", "stocked", "restock"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setShow(f)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${show === f ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"}`}
          >
            {f === "all" ? "All" : f === "stocked" ? "In stock" : "Needs restock"}
          </button>
        ))}
        <select value={status} onChange={(e) => { setStatus(e.target.value as typeof status); pg.setPage(1); }} className="rounded-full border border-stone-200 px-3 py-1 text-xs font-semibold text-stone-600">
          <option value="all">Any follow-up</option>
          <option value="open">Not contacted</option>
          <option value="contacted">Contacted</option>
          <option value="waiting">Waiting</option>
          <option value="converted">Converted</option>
          <option value="closed">Closed</option>
        </select>
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); pg.setPage(1); }}
          placeholder="Search style, size, client…"
          aria-label="Search leads"
          className="min-w-52 flex-1 rounded-lg border border-rose-100 px-3 py-1.5 text-sm outline-none focus:border-rose-300"
        />
        <button
          onClick={() =>
            downloadCsv(
              "leads.csv",
              ["model", "size", "taps", "last tap", "name", "phone"],
              shown.map((r) => [r.l.model, r.l.size, r.l.taps, r.l.lastTs, r.l.who || "", r.l.phone || ""])
            )
          }
          disabled={!shown.length}
          className="ml-auto rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-200 disabled:opacity-40"
        >
          Export CSV
        </button>
      </div>
      <p className="mt-1 text-xs text-stone-400">
        A tap counts as filled once the same style+size is later marked sold — these are the open ones. Contact shown when the client consented to follow-up.
      </p>
      {state === "loading" ? (
        <p className="mt-4 text-sm text-stone-400">Loading…</p>
      ) : state === "failed" ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
          Couldn&apos;t load leads — the writer needs the latest stock_writer.gs (kind=leads).
          <button onClick={load} className="ml-2 font-semibold underline">Retry</button>
        </div>
      ) : shown.length === 0 ? (
        <p className="mt-4 text-sm text-stone-400">{leads.length === 0 ? "No open leads — every order tap so far became a sale." : "No leads in this filter."}</p>
      ) : (
        <div className="overflow-x-auto">
        <table className="min-w-[620px] mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-stone-400">
              <th className="pb-1">Style</th><th className="pb-1">Size</th><th className="pb-1">Contact</th><th className="pb-1 text-right">Taps</th>
              <th className="pb-1 text-right">Last tap</th><th className="pb-1 text-right">Stock</th>
            </tr>
          </thead>
          <tbody>
            {pg.slice.map((r) => (
              <Fragment key={`${r.l.model}-${r.l.size}`}>
              <tr className="border-t border-rose-50">
                <td className="py-1.5 font-semibold text-stone-700">{r.p?.name || r.l.model} <span className="font-normal text-stone-400">{r.l.model}</span></td>
                <td className="py-1.5 text-stone-500">EU {r.l.size}</td>
                <td className="py-1.5">
                  {r.l.phone ? (
                    <button
                      type="button"
                      title="Message them — sends via the WhatsApp Cloud API once configured, otherwise opens your WhatsApp"
                      className="font-semibold text-emerald-600 underline decoration-emerald-300 underline-offset-2 hover:text-emerald-700"
                      onClick={() => void textLead(r)}
                    >
                      {r.l.who || "Client"} · {r.l.phone}
                    </button>
                  ) : (
                    <span className="text-stone-400">anonymous tap</span>
                  )}
                </td>
                <td className="py-1.5 text-right font-semibold text-rose-500">{r.l.taps}</td>
                <td className="py-1.5 text-right text-stone-400">{String(r.l.lastTs).slice(0, 10)}</td>
                <td className="py-1.5 text-right">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.inStock ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                    {r.inStock ? "in stock — follow up" : "sold out — restock"}
                  </span>
                  <select
                    aria-label={`Follow-up status for ${r.l.model} EU ${r.l.size}`}
                    value={r.l.status || "open"}
                    onChange={async (e) => {
                      const next = e.target.value;
                      const res = await fetch("/api/admin/leads/update", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ model: r.l.model, size: Number(r.l.size), status: next }),
                      });
                      if (res.ok) setLeads((current) => current.map((lead) =>
                        lead.model === r.l.model && String(lead.size) === String(r.l.size) ? { ...lead, status: next } : lead
                      ));
                      else toast.error("Could not save follow-up status");
                    }}
                    className="mt-1 rounded border border-stone-200 bg-white px-1 py-0.5 text-[10px] text-stone-500"
                  >
                    {["open", "contacted", "waiting", "converted", "closed"].map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                  <button
                    type="button"
                    onClick={() => setExpanded((current) => current === `${r.l.model}-${r.l.size}` ? "" : `${r.l.model}-${r.l.size}`)}
                    className="mt-1 block text-[10px] font-semibold text-rose-500 underline"
                  >
                    {expanded === `${r.l.model}-${r.l.size}` ? "Hide context" : "View context"}
                  </button>
                </td>
              </tr>
              {expanded === `${r.l.model}-${r.l.size}` && (
                <tr className="border-t border-rose-50 bg-rose-50/30">
                  <td colSpan={6} className="py-2 text-xs text-stone-500">
                    <span className="font-semibold text-stone-700">Consent-aware timeline:</span>{" "}
                    {r.l.who || r.l.phone ? `Follow-up contact: ${r.l.who || "named client"}${r.l.phone ? ` · ${r.l.phone}` : ""}. ` : "No consented contact details recorded. "}
                    {(r.l.history || []).map((event, index) => (
                      <span key={`${event.ts}-${index}`} className="ml-2 inline-block">
                        {event.type === "interest" ? "Interest" : `Follow-up: ${event.status || "updated"}`} · {String(event.ts).slice(0, 10)}
                      </span>
                    ))}
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        </div>
      )}
      <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
    </div>
  );
}

const AUDIT_KINDS: Record<string, { label: string; cls: string }> = {
  sold: { label: "Sold", cls: "bg-rose-100 text-rose-600" },
  remove: { label: "Removed", cls: "bg-amber-100 text-amber-700" },
  void: { label: "Correction", cls: "bg-amber-100 text-amber-700" },
  unvoid: { label: "Restored", cls: "bg-emerald-100 text-emerald-700" },
  restock: { label: "Restock", cls: "bg-emerald-100 text-emerald-700" },
  undo: { label: "Undo", cls: "bg-amber-100 text-amber-700" },
  interest: { label: "Order tap", cls: "bg-sky-100 text-sky-700" },
  edit: { label: "Edit", cls: "bg-violet-100 text-violet-700" },
  create: { label: "New style", cls: "bg-indigo-100 text-indigo-700" },
  receipt: { label: "Receipt", cls: "bg-teal-100 text-teal-700" },
  unsubscribe: { label: "Opt-out", cls: "bg-stone-200 text-stone-600" },
  newsletter: { label: "Newsletter", cls: "bg-rose-100 text-rose-600" },
  whatsapp: { label: "WhatsApp in", cls: "bg-emerald-100 text-emerald-700" },
};

// Audit trail — every LOG row newest-first: sales, restocks, undos, order
// taps, and admin writes (edits, new styles, receipts, opt-outs, newsletters).
function ActivityPanel({ analytics, products }: { analytics: ReturnType<typeof useAnalytics>; products: Product[] }) {
  const { data, loading, reload } = analytics;
  const { ask, dialog } = useConfirm();
  const [filter, setFilter] = useState<"all" | "stock" | "taps" | "admin">("all");
  const [search, setSearch] = useState("");
  const rawRows = data?.log || [];
  const rows = rawRows.slice().reverse();
  const correctedKeys = correctedSaleKeys(rawRows);
  const groups: Record<typeof filter, (a: string) => boolean> = {
    all: () => true,
    stock: (a) => a === "sold" || a === "remove" || a === "restock" || a === "undo" || a === "void" || a === "unvoid",
    taps: (a) => a === "interest",
    admin: (a) => ["edit", "create", "receipt", "unsubscribe", "newsletter", "whatsapp"].includes(a),
  };
  const query = search.trim().toLowerCase();
  const shown = rows.filter((r) =>
    groups[filter](r.action) &&
    (!query || [r.action, r.model, r.size, r.note].some((value) => String(value || "").toLowerCase().includes(query)))
  );
  const pg = usePager(shown, 15);
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const voidSale = async (r: LogRow) => {
    if (!(await ask({ title: "Correct this sale as not sold?", body: "This removes the sale from reports and revenue without changing current stock.", confirmLabel: "Correct sale" }))) return;
    try {
      const res = await fetch("/api/admin/sold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: r.model,
          size: r.size,
          action: "voidSale",
          targetTs: r.ts,
          targetNote: r.note,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Couldn't correct sale");
        return;
      }
      toast.success("Sale corrected — stock was not changed");
      await reload();
    } catch {
      toast.error("Couldn't correct sale");
    }
  };
  const restoreSale = async (r: LogRow) => {
    if (!(await ask({ title: "Restore this sale?", body: "This restores the sale in reports and revenue without changing current stock.", confirmLabel: "Restore sale" }))) return;
    try {
      const res = await fetch("/api/admin/sold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: r.model, size: r.size, action: "restoreSale", targetTs: r.ts, targetNote: r.note }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Couldn't restore sale");
        return;
      }
      toast.success("Sale restored — stock was not changed");
      await reload();
    } catch {
      toast.error("Couldn't restore sale");
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-rose-100 bg-white p-6 text-center">
        <p className="text-sm text-stone-400">{loading ? "Loading activity…" : "Could not load the log — check the writer deployment."}</p>
        {!loading && <button onClick={reload} className="mt-3 rounded-lg bg-rose-500 px-4 py-1.5 text-sm font-semibold text-white">Retry</button>}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-rose-100 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-stone-800">Activity log <span className="font-normal text-stone-400">({shown.length})</span></h2>
        <button
          onClick={() => downloadCsv("petal-activity.csv", ["when", "action", "model", "style", "size", "detail"], shown.map((r) => {
            const p = bySku.get(r.model);
            return [String(r.ts), r.action, r.model, p ? `${p.name} · ${p.color}` : "", r.size, r.note || ""];
          }))}
          className="text-xs font-semibold text-rose-500"
        >
          Export CSV
        </button>
      </div>
      <p className="mt-1 text-xs text-stone-400">
        Everything the sheet has recorded — sales, restocks, undos, order taps, and admin writes (edits, new styles, receipts, opt-outs, newsletters). The last {rows.length} events.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {([
          ["all", "All"],
          ["stock", "Stock changes"],
          ["taps", "Order taps"],
          ["admin", "Admin actions"],
        ] as const).map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${filter === k ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"}`}>
            {label}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); pg.setPage(1); }}
          placeholder="Search action, SKU, size, note…"
          aria-label="Search activity"
          className="min-w-56 flex-1 rounded-lg border border-rose-100 px-3 py-1.5 text-sm outline-none focus:border-rose-300"
        />
      </div>
      {shown.length === 0 ? (
        <p className="mt-4 text-sm text-stone-400">Nothing logged yet — events appear here as they happen.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-[640px] mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-stone-400">
                <th className="pb-1">When</th><th className="pb-1">Action</th><th className="pb-1">Style</th>
                <th className="pb-1">Size</th><th className="pb-1">Detail</th><th className="pb-1">Correction</th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.map((r, i) => {
                const p = bySku.get(r.model);
                const kind = AUDIT_KINDS[r.action];
                const corrected = correctedKeys.has(`${r.model}|${r.size}|${r.ts}`);
                const restored = rows.some((v) => v.action === "unvoid" && v.model === r.model && String(v.size) === String(r.size) && String(v.note) === `unvoid sold ${r.ts} ${r.note}`);
                return (
                  <tr key={`${r.ts}-${i}`} className="border-t border-rose-50">
                    <td className="py-1.5 pr-3 whitespace-nowrap text-stone-500">{String(r.ts).replace("T", " ").slice(0, 16)}</td>
                    <td className="py-1.5 pr-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${kind?.cls || "bg-stone-100 text-stone-600"}`}>{kind?.label || r.action}</span>
                    </td>
                    <td className="py-1.5 pr-3 font-semibold text-stone-700">
                      {p ? `${p.name} · ${p.color}` : (r.model === "-" ? "—" : r.model)}
                      {r.model !== "-" && <span className="block text-xs font-normal text-stone-400">{r.model}</span>}
                    </td>
                    <td className="py-1.5 pr-3 text-stone-500">{r.size ? `EU ${r.size}` : "—"}</td>
                    <td className="py-1.5 text-stone-500">{r.note || "—"}</td>
                    <td className="py-1.5">
                      {r.action === "sold" && !restored && (
                        <button
                          type="button"
                          onClick={() => void (corrected ? restoreSale(r) : voidSale(r))}
                          className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100"
                        >
                          {corrected ? "Restore sale" : "Not sold"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={pg.page} pages={pg.pages} onPage={pg.setPage} />
      {dialog}
    </div>
  );
}

// Compose + send a newsletter to every subscriber. The template wraps the
// message + featured styles in the brand frame; the writer sends via MailApp
// and reports sent/failed/remaining (Gmail caps ~100 recipients/day).
function NewsletterPanel({ products }: { products: Product[] }) {
  const { ask, dialog } = useConfirm();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ total: number; sent: number; failed: number; remaining: number } | null>(null);

  const inStock = products.filter((p) => totalPairs(p) > 0);
  const featured = picked.map((sku) => products.find((p) => p.sku === sku)).filter(Boolean) as Product[];
  const toggle = (sku: string) =>
    setPicked((s) => (s.includes(sku) ? s.filter((x) => x !== sku) : s.length >= 4 ? s : [...s, sku]));

  const site = typeof window === "undefined" ? "" : window.location.origin;
  const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Attribute values also need quotes escaped — a crafted product URL could
  // otherwise break out of src="…" into new attributes.
  const escAttr = (s: string) => escHtml(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  // Sheet photos can be relative (/products/…) or absolute — don't prefix
  // absolute URLs with the site origin.
  const abs = (u: string) => (/^https?:\/\//i.test(u) ? u : site + u);
  const paragraphs = message.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const html = `<!doctype html><html><body style="margin:0;background:#fff7f8;font-family:Georgia,serif;color:#44403c">
<div style="max-width:560px;margin:0 auto;padding:24px">
  <div style="text-align:center">
    <img src="${site}/brand/logo.jpg" alt="Petal Steps" width="72" style="border-radius:16px"/>
    <h1 style="font-size:22px;color:#f43f5e;margin:8px 0 0">Petal Steps</h1>
  </div>
  <div style="background:#ffffff;border:1px solid #ffe4e6;border-radius:16px;padding:20px;margin-top:16px">
    ${subject ? `<h2 style="margin:0 0 12px;font-size:18px;color:#1c1917">${escHtml(subject)}</h2>` : ""}
    ${paragraphs.map((p) => `<p style="font-size:14px;line-height:1.6;margin:0 0 10px">${escHtml(p).replace(/\n/g, "<br/>")}</p>`).join("")}
    ${featured.length ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr>${featured.map((p) => `<td align="center" style="padding:4px"><img src="${escAttr(abs(p.img))}" alt="${escAttr(p.name)}" width="120" style="border-radius:12px;display:block"/><div style="font-size:12px;margin-top:6px">${escHtml(p.name)}</div><div style="font-size:12px;font-weight:bold;color:#f43f5e">K${p.price}</div></td>`).join("")}</tr></table>` : ""}
    <p style="text-align:center;margin:20px 0 0"><a href="${site}" style="background:#f43f5e;color:#fff;padding:10px 24px;border-radius:999px;text-decoration:none;font-size:14px;font-weight:bold">Shop the collection</a></p>
  </div>
  <p style="text-align:center;font-size:11px;color:#a8a29e;margin-top:16px">
    Petal Steps · Munali Rd 4774, Lusaka · You&apos;re getting this because you joined the Petal List.<br/>
    Reply STOP to unsubscribe, or order on WhatsApp +260 760 732 751.
  </p>
</div></body></html>`;
  const text = [
    "PETAL STEPS" + (subject ? " — " + subject : ""),
    ...paragraphs,
    featured.map((p) => `· ${p.name} — K${p.price}`).join("\n"),
    "Shop: " + site,
    "WhatsApp orders: +260 760 732 751",
    "Reply STOP to unsubscribe.",
  ].filter((s) => s !== "").join("\n\n");

  const send = async () => {
    if (!subject.trim() || !message.trim()) {
      toast.error("Subject and message are required");
      return;
    }
    if (!(await ask({ title: "Send to ALL subscribers now?", body: "Every active Petal List subscriber gets this email. It can't be undone.", confirmLabel: "Send newsletter" }))) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, html, text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        toast.error(data.error || "Send failed");
        return;
      }
      setResult({ total: data.total, sent: data.sent, failed: data.failed, remaining: data.remaining });
      toast.success(`Sent to ${data.sent} subscriber${data.sent === 1 ? "" : "s"}`);
    } catch {
      toast.error("Send failed — network error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h2 className="font-semibold text-stone-800">Newsletter</h2>
        <p className="mt-1 text-xs text-stone-400">
          Goes to every Petal List subscriber. Gmail sends ~100/day — if the list is bigger the rest go tomorrow (rerun the send).
        </p>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Subject — e.g. New arrivals just landed"
          aria-label="Newsletter subject"
          className={`${inputCls} mt-3`}
        />
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={"Write the message…\n\nBlank lines split paragraphs. Keep it short and warm."}
          aria-label="Newsletter message"
          rows={6}
          className={`${inputCls} mt-2 resize-y`}
        />
        <p className="mt-3 text-xs font-semibold text-stone-500">Feature up to 4 in-stock styles (tap to add):</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {inStock.slice(0, 24).map((p) => (
            <button
              key={p.sku}
              onClick={() => toggle(p.sku)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                picked.includes(p.sku)
                  ? "border-rose-400 bg-rose-50 text-rose-600"
                  : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
        <button
          onClick={send}
          disabled={sending}
          className="mt-4 rounded-lg bg-rose-500 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
        >
          {sending ? "Sending…" : "Send to all subscribers"}
        </button>
        {result && (
          <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {result.sent} sent{result.failed ? ` · ${result.failed} failed` : ""}
            {result.remaining ? ` · ${result.remaining} left for tomorrow (Gmail daily quota)` : ""}
            {" · "}list total {result.total}
          </p>
        )}
      </div>
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h3 className="text-sm font-semibold text-stone-600">Preview</h3>
        <iframe title="Newsletter preview" sandbox="" srcDoc={html} className="mt-2 h-[480px] w-full rounded-xl border border-stone-100" />
      </div>
      {dialog}
    </div>
  );
}

export default function AdminPage() {
  const { ask, dialog } = useConfirm();
  const [state, setState] = useState<"loading" | "login" | "ready">("loading");
  const [configured, setConfigured] = useState(true);
  const [source, setSource] = useState<string>("");
  const [products, setProducts] = useState<Product[]>([]);
  const [passcode, setPasscode] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [editing, setEditing] = useState("");
  const [editDirty, setEditDirty] = useState(false);
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out" | "hidden" | "matte" | "glossy" | "statement" | "red-bottom">("all");
  const [stockSearch, setStockSearch] = useState("");
  const [adminSearch, setAdminSearch] = useState("");
  const [view, setView] = useState<"dashboard" | "stock" | "analytics" | "reports" | "records" | "compliance" | "petty-cash" | "digest" | "assistant" | "sandbox" | "add" | "list" | "newsletter" | "leads" | "activity">("dashboard");
  const analytics = useAnalytics();

  const loadProducts = useCallback(async () => {
    const res = await fetch("/api/products?all=1", { cache: "no-store" });
    const data = await res.json();
    setProducts(data.products || []);
    setSource(data.source || "");
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName || "")) {
        event.preventDefault();
        document.getElementById("admin-global-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/admin/session", { cache: "no-store" });
      const s = await res.json();
      setConfigured(s.configured);
      if (s.authed) {
        await loadProducts();
        setState("ready");
      } else setState("login");
    })();
  }, [loadProducts]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ passcode }),
    });
    if (res.ok) {
      await loadProducts();
      setState("ready");
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Login failed");
    }
  };

  // Every path that can drop an open editor's unsaved state — Cancel, the
  // row's Close button, opening another product, or switching tabs — funnels
  // through here so the discard confirm fires exactly once.
  const discardEdits = () =>
    ask({ title: "Discard your edits?", body: "Your product changes haven't been saved yet.", confirmLabel: "Discard" });
  const closeEditor = async (next = "") => {
    if (editDirty && !(await discardEdits())) return false;
    setEditing(next);
    return true;
  };
  const goView = async (v: typeof view) => {
    if (view === v) return;
    if (!(await closeEditor(""))) return;
    setView(v);
  };

  const logout = async () => {
    if (!(await ask({ title: "Log out of admin?", confirmLabel: "Log out" }))) return;
    await fetch("/api/admin/logout", { method: "POST" });
    setState("login");
  };

  const adjust = async (p: Product, size: number, delta: number, action?: "remove", undo = false) => {
    let receiptNo = "";
    if (!undo && !action && delta < 0) {
      receiptNo = window.prompt("Enter the receipt number already registered as Valid sale in Admin → Compliance:")?.trim() || "";
      if (!receiptNo) {
        toast.error("A receipt number is required to record a sale");
        return;
      }
    }
    const undoAction = undo ? action : undefined;
    const ok = await ask(
      undo
        ? { title: `Undo the last change on ${p.name} EU ${size}?`, confirmLabel: "Undo" }
        : action === "remove"
          ? { title: `Remove ${p.name} EU ${size} from available stock?`, body: `Stock goes from ${p.stock[size] ?? 0} to ${(p.stock[size] ?? 0) - 1}. This will not count as a sale or revenue.`, confirmLabel: "Remove from stock" }
          : delta < 0
          ? { title: `Mark one ${p.name} EU ${size} as sold?`, body: `Stock goes from ${p.stock[size] ?? 0} to ${(p.stock[size] ?? 0) - 1}.`, confirmLabel: "Mark sold" }
          : { title: `Restock one ${p.name} EU ${size}?`, body: `Stock goes from ${p.stock[size] ?? 0} to ${(p.stock[size] ?? 0) + 1}.`, confirmLabel: "Restock" }
    );
    if (!ok) return;
    const key = `${p.sku}-${size}`;
    setBusyKey(key);
    try {
      const res = await fetch("/api/admin/sold", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: p.sku, size, delta, action, undo, undoAction, receiptNo }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Update failed");
        return;
      }
      setProducts((ps) =>
        ps.map((q) =>
          q.sku !== p.sku
            ? q
            : {
                ...q,
                stock: d.count > 0
                  ? { ...q.stock, [size]: d.count }
                  : Object.fromEntries(Object.entries(q.stock).filter(([s]) => Number(s) !== size)),
              }
        )
      );
      // No Undo offered on an undo write — undo-of-undo can't be
      // expressed in the log and would corrupt the net counts.
      toast.success(`${p.name} EU ${size}: ${d.previous} → ${d.count}`,
        undo ? undefined : { action: { label: "Undo", onClick: () => adjust(p, size, -delta, action, true) } });
    } catch {
      toast.error("Update failed");
    } finally {
      setBusyKey("");
    }
  };

  // Hide/publish writes ACTIVE on the sheet — storefront hides the style but
  // it stays editable here. `active` is any field updateProduct accepts.
  const toggleHidden = async (p: Product) => {
    const ok = await ask(
      p.hidden
        ? { title: `Publish ${p.name} back to the storefront?`, body: "Shoppers see it again within ~a minute.", confirmLabel: "Publish" }
        : { title: `Hide ${p.name} from the storefront?`, body: "Stock stays on the sheet and in reports; shoppers stop seeing the style.", confirmLabel: "Hide" }
    );
    if (!ok) return;
    setBusyKey(p.sku);
    try {
      const res = await fetch("/api/admin/product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: p.sku, active: p.hidden ? "TRUE" : "hidden" }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.error || "Update failed");
        return;
      }
      setProducts((ps) => ps.map((q) => (q.sku === p.sku ? { ...q, hidden: !p.hidden } : q)));
      toast.success(p.hidden ? `${p.name} is live on the storefront` : `${p.name} hidden from the storefront`);
    } catch {
      toast.error("Update failed");
    } finally {
      setBusyKey("");
    }
  };

  const stockShown = products.filter((p) => {
    const query = stockSearch.trim().toLowerCase();
    if (query && ![p.sku, p.name, p.color, p.cat].some((value) => String(value || "").toLowerCase().includes(query))) return false;
    const tp = totalPairs(p);
    if (stockFilter === "hidden") return !!p.hidden;
    if (stockFilter === "low") return tp > 0 && tp <= 5;
    if (stockFilter === "out") return tp === 0;
    if (stockFilter === "all") return true;
    return p.cat === stockFilter;
  });
  const stockPg = usePager(stockShown, 10);

  // Page/filter changes can unmount an open EditForm — funnel them through
  // the same discard confirm as closeEditor before they take effect.
  const goStockPage = async (p: number) => {
    if (p === stockPg.page) return;
    if (await closeEditor()) stockPg.setPage(p);
  };
  const goStockFilter = async (f: typeof stockFilter) => {
    if (f === stockFilter) return;
    if (await closeEditor()) setStockFilter(f);
  };

  if (state === "loading") {
    return <main id="main" tabIndex={-1} className="mx-auto w-[min(720px,92%)] py-16 text-center text-stone-500">Loading…</main>;
  }

  if (!configured) {
    return (
      <main id="main" tabIndex={-1} className="mx-auto w-[min(720px,92%)] py-16 text-center">
        <h1 className="text-2xl font-bold text-stone-800">Admin not configured</h1>
        <p className="mt-3 text-stone-500">
          Set <code>ADMIN_PASSCODE</code>, <code>STOCK_WRITER_URL</code> and{" "}
          <code>STOCK_WRITER_TOKEN</code> in the environment, then redeploy.
        </p>
      </main>
    );
  }

  if (state === "login") {
    return (
      <main id="main" tabIndex={-1} className="mx-auto w-[min(420px,92%)] py-16">
        <Image src="/brand/logo-mark.png" alt="Petal Steps by Thandiwe Mwaba" width={1013} height={552} className="h-16 w-auto" />
        <h1 className="mt-3 font-script text-3xl text-rose-500">Stock admin</h1>
        <p className="mt-1 text-sm text-stone-500">Sign in to mark sizes sold or restock.</p>
        <form onSubmit={login} className="mt-6 flex gap-2">
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Passcode"
            aria-label="Admin passcode"
            autoComplete="current-password"
            className="flex-1 rounded-xl border border-rose-100 bg-white px-4 py-3 text-sm outline-none focus:border-rose-300"
            autoFocus
          />
          <button className="rounded-xl bg-rose-500 px-5 py-3 text-sm font-semibold text-white hover:bg-rose-600">
            Sign in
          </button>
        </form>
      </main>
    );
  }

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-[min(1180px,94%)] py-8 pb-24 md:pb-8">
      <div className="flex items-center gap-3">
        <Image src="/brand/logo.jpg" alt="Petal Steps" width={1080} height={1080} className="h-10 w-10 rounded-full" />
        <h1 className="font-script text-3xl text-rose-500">Stock admin</h1>
        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-600">
          {products.length} styles · {products.reduce((a, p) => a + totalPairs(p), 0)} pairs ·{" "}
          {source === "sheet" ? "live sheet" : "fallback catalogue"}
        </span>
        <button onClick={logout} className="ml-auto text-sm font-semibold text-stone-500 hover:text-rose-500">
          Sign out
        </button>
      </div>
      <nav aria-label="Admin sections" className="sticky top-2 z-20 mt-4 flex gap-2 overflow-x-auto rounded-2xl border border-rose-100 bg-white/90 p-2 shadow-sm backdrop-blur">
        {(["dashboard", "stock", "analytics", "add", "reports", "records", "compliance", "petty-cash", "digest", "assistant", "sandbox", "list", "newsletter", "leads", "activity"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => goView(v)}
            aria-current={view === v ? "page" : undefined}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold capitalize transition-colors ${
              view === v ? "bg-rose-500 text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200"
            }`}
          >
            {v === "add" ? "add style" : v === "list" ? "mailing list" : v === "petty-cash" ? "petty cash" : v === "sandbox" ? "campaign sandbox" : v}
          </button>
        ))}
      </nav>
      <div className="relative mt-3">
        <label htmlFor="admin-global-search" className="sr-only">Search admin records</label>
        <input
          id="admin-global-search"
          type="search"
          value={adminSearch}
          onChange={(e) => setAdminSearch(e.target.value)}
          placeholder="Search styles, SKUs, or jump to a section… (press /)"
          className="w-full rounded-xl border border-rose-100 bg-white px-4 py-2.5 pr-16 text-sm outline-none focus:border-rose-300"
        />
        <span className="pointer-events-none absolute right-3 top-2.5 rounded border border-stone-200 px-1.5 py-0.5 text-[10px] font-bold text-stone-400">/</span>
        {adminSearch.trim() && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-rose-100 bg-white p-2 shadow-xl">
            <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Matching styles</p>
            {products.filter((p) => `${p.name} ${p.sku} ${p.color || ""}`.toLowerCase().includes(adminSearch.trim().toLowerCase())).slice(0, 6).map((p) => (
              <button
                key={p.sku}
                type="button"
                onClick={() => { setStockSearch(p.sku); setStockFilter("all"); setAdminSearch(""); setView("stock"); }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm hover:bg-rose-50"
              >
                <span className="font-semibold text-stone-700">{p.name}</span>
                <span className="text-xs text-stone-400">{p.sku}</span>
              </button>
            ))}
            <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Jump to</p>
            {(["records", "compliance", "petty-cash", "reports", "digest", "assistant", "sandbox"] as const).filter((v) => v.replace("-", " ").includes(adminSearch.trim().toLowerCase())).map((v) => (
              <button key={v} type="button" onClick={() => { setAdminSearch(""); setView(v); }} className="block w-full rounded-lg px-2 py-2 text-left text-sm capitalize hover:bg-rose-50">
                Open {v.replace("-", " ")} →
              </button>
            ))}
          </div>
        )}
      </div>
      {view === "dashboard" && (
        <div className="mt-6"><DashboardPanel products={products} analytics={analytics} go={goView} /></div>
      )}
      {view === "analytics" && (
        <div className="mt-6"><AnalyticsPanel analytics={analytics} products={products} stockLive={source === "sheet"} /></div>
      )}
      {view === "add" && (
        <div className="mt-6">
          <AddStylePanel
            onCreated={async () => {
              await loadProducts();
              setEditing("");
              setView("stock");
            }}
          />
          <div className="mt-4">
            <BulkImport
              onDone={async () => {
                await loadProducts();
                setEditing("");
                setView("stock");
              }}
            />
          </div>
        </div>
      )}
      {view === "reports" && <div className="mt-6"><ReportsPanel products={products} /></div>}
      {view === "records" && <div className="mt-6"><RecordsPanel /></div>}
      {view === "compliance" && <div className="mt-6"><CompliancePanel /></div>}
      {view === "petty-cash" && <div className="mt-6"><PettyCashPanel /></div>}
      {view === "digest" && <div className="mt-6"><DigestPanel /></div>}
      {view === "assistant" && <div className="mt-6"><AdminAssistantPanel /></div>}
      {view === "sandbox" && <div className="mt-6"><CampaignSandboxPanel products={products} /></div>}
      {view === "list" && <div className="mt-6"><SubscribersPanel /></div>}
      {view === "newsletter" && <div className="mt-6"><NewsletterPanel products={products} /></div>}
      {view === "leads" && <div className="mt-6"><LeadsPanel products={products} /></div>}
      {view === "activity" && <div className="mt-6"><ActivityPanel analytics={analytics} products={products} /></div>}
      {source !== "sheet" && view === "stock" && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          The shop is on the fallback catalogue — stock writes still go to the sheet, but the site
          won't reflect them until PRODUCTS_SHEET_CSV_URL works again.
        </p>
      )}
      {view === "stock" && <div className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={stockSearch}
            onChange={(e) => { setStockSearch(e.target.value); stockPg.setPage(1); }}
            placeholder="Search style, SKU, colour…"
            aria-label="Search stock"
            className="min-w-56 flex-1 rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
          />
          {([
            ["all", `All (${stockSearch.trim() ? stockShown.length : products.length})`],
            ["low", "Low stock"],
            ["out", "Sold out"],
            ["hidden", `Hidden (${products.filter((p) => p.hidden).length})`],
            ["matte", "Matte"],
            ["glossy", "Glossy"],
            ["statement", "Statement"],
            ["red-bottom", "Red Bottom"],
          ] as const).map(([f, label]) => (
            <button
              key={f}
              onClick={() => void goStockFilter(f)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${stockFilter === f ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 bg-white text-stone-500 hover:border-rose-200"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {stockPg.slice.map((p) => (
          <section key={p.sku} className="rounded-2xl border border-rose-100 bg-white p-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.img}
                alt={p.name}
                className="h-16 w-16 shrink-0 rounded-xl border border-rose-100 object-cover"
              />
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="font-semibold text-stone-800">{p.name}</h2>
                {p.hidden && (
                  <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-500">
                    Hidden from shop
                  </span>
                )}
                <span className="text-xs text-stone-400">
                  {p.sku} · {p.color} · K{p.price}
                </span>
              </div>
              <button
                disabled={busyKey === p.sku}
                onClick={() => void toggleHidden(p)}
                className={`ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${p.hidden ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-stone-100 text-stone-600 hover:bg-stone-200"}`}
              >
                {p.hidden ? "Publish" : "Hide"}
              </button>
              <button
                onClick={() => void closeEditor(editing === p.sku ? "" : p.sku)}
                className="rounded-lg bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-200"
              >
                {editing === p.sku ? "Close" : "Edit"}
              </button>
            </div>
            {editing === p.sku && (
              <EditForm
                product={p}
                onCancel={() => void closeEditor("")}
                onDirty={setEditDirty}
                onSaved={(fields) => {
                  setProducts((ps) =>
                    ps.map((q) => (q.sku === p.sku ? { ...q, ...fields } : q))
                  );
                  setEditing("");
                }}
              />
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {Array.from({ length: 11 }, (_, i) => 35 + i).map((size) => {
                const count = p.stock[size] ?? 0;
                const key = `${p.sku}-${size}`;
                return (
                  <div
                    key={size}
                    className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 text-sm ${
                      count > 0 ? "border-rose-200 bg-rose-50" : "border-stone-200 bg-stone-50 opacity-60"
                    }`}
                  >
                    <span className="w-12 font-semibold text-stone-700">
                      EU{size} <span className="font-normal text-stone-400">×{count}</span>
                    </span>
                    <button
                      disabled={busyKey === key || count === 0}
                      onClick={() => adjust(p, size, -1)}
                      title="Mark one sold"
                      className="h-7 w-7 rounded-lg bg-rose-500 font-bold text-white hover:bg-rose-600 disabled:opacity-30"
                    >
                      −
                    </button>
                    <button
                      disabled={busyKey === key || count === 0}
                      onClick={() => adjust(p, size, -1, "remove")}
                      title="Remove from available stock without recording a sale"
                      aria-label={`Remove ${p.name} EU ${size} from available stock`}
                      className="h-7 rounded-lg bg-amber-100 px-2 text-xs font-bold text-amber-700 hover:bg-amber-200 disabled:opacity-30"
                    >
                      Remove
                    </button>
                    <button
                      disabled={busyKey === key}
                      onClick={() => adjust(p, size, +1)}
                      title="Restock one"
                      className="h-7 w-7 rounded-lg bg-stone-200 font-bold text-stone-700 hover:bg-stone-300 disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        <Pager page={stockPg.page} pages={stockPg.pages} onPage={(p) => void goStockPage(p)} />
      </div>}
      <div className="fixed inset-x-3 bottom-3 z-30 flex gap-2 rounded-2xl border border-rose-100 bg-white/95 p-2 shadow-xl backdrop-blur md:hidden">
        {([["stock", "Stock"], ["petty-cash", "Cash"], ["assistant", "Ask"]] as const).map(([target, label]) => (
          <button key={target} type="button" onClick={() => void goView(target)} className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold ${view === target ? "bg-rose-500 text-white" : "bg-stone-100 text-stone-600"}`}>
            {label}
          </button>
        ))}
      </div>
      <AdminAssistantBubble />
      {dialog}
    </main>
  );
}
