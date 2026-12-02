"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";

type RegisterRow = {
  receipt_no: string; issue_date: string; period: string; status: string;
  client?: string; amount?: string | number; items?: string; notes?: string; evidence_url?: string;
};
type ExceptionRow = {
  id: string; period: string; receipt_no?: string; type: string;
  severity: string; details: string; status: string; resolution?: string;
};
type PeriodRow = {
  period: string; status: string; gross_turnover: string; receipt_count: string;
  exception_count: string; calculated_tax: string; ack_ref?: string; payment_ref?: string;
};
type ComplianceData = {
  register: RegisterRow[]; exceptions: ExceptionRow[]; periods: PeriodRow[];
  evidence: { period: string; type: string; name: string; content_url?: string }[];
  reconciliations: { date: string; period: string; receipt_total: string; difference: string; status: string; notes?: string }[];
  saleEvidence: { sale_ts: string; model: string; size: string; receipt_no: string; evidence_url?: string }[];
};
type LegacySale = { ts: string; action?: string; model: string; size: string; note: string };

const fieldCls = "w-full rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";
const previousPeriod = () => {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return d.toISOString().slice(0, 7);
};
const today = () => new Date().toISOString().slice(0, 10);

export function CompliancePanel() {
  const { ask, dialog } = useConfirm();
  const [data, setData] = useState<ComplianceData | null>(null);
  const [period, setPeriod] = useState(previousPeriod);
  const [receiptNo, setReceiptNo] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [amount, setAmount] = useState("");
  const [client, setClient] = useState("");
  const [items, setItems] = useState("");
  const [status, setStatus] = useState("valid");
  const [exception, setException] = useState("");
  const [ackRef, setAckRef] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [actualTax, setActualTax] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [registerStep, setRegisterStep] = useState("");
  const [registeredReceipt, setRegisteredReceipt] = useState("");
  const [registeredEvidence, setRegisteredEvidence] = useState<boolean | null>(null);
  const [evidenceSaving, setEvidenceSaving] = useState("");
  const [reconDate, setReconDate] = useState(new Date().toISOString().slice(0, 10));
  const [cashTotal, setCashTotal] = useState("");
  const [mobileMoneyTotal, setMobileMoneyTotal] = useState("");
  const [bankTotal, setBankTotal] = useState("");
  const [outstandingTotal, setOutstandingTotal] = useState("");
  const [reconNotes, setReconNotes] = useState("");
  const [legacySales, setLegacySales] = useState<LegacySale[]>([]);
  const [legacySearch, setLegacySearch] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/compliance", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not load compliance data");
      setData({ register: json.register || [], exceptions: json.exceptions || [], periods: json.periods || [], evidence: json.evidence || [], reconciliations: json.reconciliations || [], saleEvidence: json.saleEvidence || [] });
      const analytics = await fetch("/api/admin/analytics", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}));
      const linked = new Set((json.saleEvidence || []).map((r: { sale_ts: string; model: string; size: string }) => `${r.sale_ts}|${r.model}|${r.size}`));
      setLegacySales((analytics.log || []).filter((r: LegacySale) =>
        r.action === "sold" && !/· receipt\s+\S+/i.test(String(r.note || "")) &&
        !linked.has(`${r.ts}|${r.model}|${r.size}`)
      ));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load compliance data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const current = data?.register.filter((r) => r.period === period) || [];
  const savedPeriod = data?.periods.find((p) => p.period === period);
  useEffect(() => {
    setAckRef(savedPeriod?.ack_ref || "");
    setPaymentRef(savedPeriod?.payment_ref || "");
    setActualTax("");
  }, [period, savedPeriod?.ack_ref, savedPeriod?.payment_ref]);
  const open = data?.exceptions.filter((e) => e.period === period && e.status !== "resolved") || [];
  const legacyQuery = legacySearch.trim().toLowerCase();
  const shownLegacySales = legacySales.filter((sale) =>
    !legacyQuery ||
    [sale.ts, sale.model, sale.size, sale.note].some((value) =>
      String(value || "").toLowerCase().includes(legacyQuery)
    )
  );
  const gross = current.filter((r) => r.status === "valid").reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const reconReceipts = data?.register.filter((r) => r.issue_date === reconDate && r.status === "valid").reduce((n, r) => n + (Number(r.amount) || 0), 0) || 0;
  const planningTax = gross > 2500 ? Math.round((gross - 2500) * 0.05) : 0;
  const gaps = useMemo(() => {
    const series = new Map<string, number[]>();
    current.forEach((r) => {
      const raw = String(r.receipt_no).trim();
      const match = /^(.*?)(\d+)$/.exec(raw);
      if (!match) return;
      const key = match[1].toUpperCase() || "PHYSICAL";
      const nums = series.get(key) || [];
      nums.push(parseInt(match[2], 10));
      series.set(key, nums);
    });
    const out: string[] = [];
    series.forEach((values, key) => {
      const nums = [...new Set(values)].sort((a, b) => a - b);
      for (let n = nums[0]; n <= nums[nums.length - 1]; n++) {
        if (!nums.includes(n)) out.push(`${key === "PHYSICAL" ? "" : key}${String(n).padStart(4, "0")}`);
      }
    });
    return out;
  }, [current]);

  const post = async (action: string, fields: Record<string, string | number>) => {
    const res = await fetch("/api/admin/compliance", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, fields }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || "Compliance write failed");
    await load();
  };

  const addReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(await ask({ title: `Register receipt ${receiptNo}?`, body: "Receipt numbers are permanent and cannot be reused.", confirmLabel: "Register receipt" }))) return;
    const savedReceiptNo = receiptNo.trim();
    setRegistering(true);
    setRegisterStep(receiptFile ? "Uploading receipt evidence…" : "Saving receipt record…");
    setRegisteredReceipt("");
    setRegisteredEvidence(null);
    let receiptSaved = false;
    try {
      let evidenceUrl = "";
      if (receiptFile) {
        const image = await prepareImage(receiptFile);
        const upload = await fetch("/api/admin/upload-photo", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(image),
        });
        const uploadJson = await upload.json().catch(() => ({}));
        if (!upload.ok || !uploadJson.ok) throw new Error(uploadJson.error || "Could not upload receipt image");
        evidenceUrl = String(uploadJson.url);
      }
      setRegisterStep("Saving receipt record…");
      await post("registerReceipt", { receiptNo, issueDate, period, status, amount, client, items, evidenceUrl });
      receiptSaved = true;
      setRegisteredReceipt(savedReceiptNo);
      if (evidenceUrl) {
        setRegisterStep("Linking receipt evidence…");
        await post("addFilingEvidence", {
          period, type: "receipt_image", name: `Receipt ${receiptNo}`, contentUrl: evidenceUrl,
        });
        setRegisteredEvidence(true);
      } else {
        setRegisteredEvidence(false);
      }
      setReceiptNo(""); setIssueDate(""); setAmount(""); setClient(""); setItems("");
      setReceiptFile(null); setOcrText("");
      setRegisteredReceipt(savedReceiptNo);
      setRegisterStep("");
      toast.success("Receipt registered");
    } catch (e) {
      setRegisterStep("");
      toast.error(receiptSaved
        ? "Receipt was saved, but its evidence link needs attention"
        : e instanceof Error ? e.message : "Could not register receipt");
    } finally {
      setRegistering(false);
    }
  };

  const scanReceipt = async () => {
    if (!receiptFile) return;
    setOcrLoading(true);
    try {
      const image = await prepareImage(receiptFile);
      const res = await fetch("/api/admin/compliance/ocr", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mime: image.type, data: image.data }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not scan receipt");
      setOcrText(String(json.text || ""));
      toast.success("OCR draft ready — verify it against the receipt");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not scan receipt");
    } finally {
      setOcrLoading(false);
    }
  };

  const replaceEvidence = async (receipt: RegisterRow, file: File) => {
    setEvidenceSaving(receipt.receipt_no);
    try {
      const image = await prepareImage(file);
      const upload = await fetch("/api/admin/upload-photo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(image),
      });
      const uploadJson = await upload.json().catch(() => ({}));
      if (!upload.ok || !uploadJson.ok) throw new Error(uploadJson.error || "Could not upload replacement image");
      await post("updateReceiptEvidence", { receiptNo: receipt.receipt_no, evidenceUrl: String(uploadJson.url) });
      toast.success(`Receipt ${receipt.receipt_no} evidence updated`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update receipt evidence");
    } finally {
      setEvidenceSaving("");
    }
  };

  const addException = async () => {
    if (!exception.trim()) return;
    try {
      await post("recordReceiptException", { period, type: "manual_review", severity: "review", details: exception });
      setException(""); toast.success("Exception recorded");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not record exception"); }
  };

  const saveReconciliation = async () => {
    try {
      await post("recordDailyReconciliation", {
        date: reconDate, period: reconDate.slice(0, 7), receiptTotal: reconReceipts,
        cashTotal, mobileMoneyTotal, bankTotal, outstandingTotal, notes: reconNotes,
      });
      setReconNotes("");
      toast.success("Daily reconciliation saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save reconciliation"); }
  };

  const linkLegacySale = async (sale: LegacySale, receiptNo: string) => {
    if (!receiptNo.trim()) return;
    try {
      await post("linkSaleReceipt", { saleTs: sale.ts, model: sale.model, size: sale.size, receiptNo });
      setLegacySales((rows) => rows.filter((r) => r !== sale));
      toast.success("Receipt linked to historical sale");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not link receipt"); }
  };

  const syncReceipts = async () => {
    try {
      const res = await fetch("/api/admin/compliance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "syncReceiptRegister", fields: {} }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not sync receipts");
      await load();
      toast.success(`${json.added || 0} existing receipts added to the register`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not sync receipts"); }
  };

  const resolve = async (row: ExceptionRow) => {
    const resolution = window.prompt("Verified resolution for this exception:");
    if (!resolution?.trim()) return;
    try {
      await post("resolveReceiptException", { id: row.id, resolution });
      toast.success("Exception resolved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not resolve exception"); }
  };

  const exportFilingPack = () => {
    const esc = (v: unknown) => {
      const value = String(v ?? "");
      const safe = /^[=+\-@]/.test(value) ? "'" + value : value;
      return `"${safe.replace(/"/g, "\"\"")}"`;
    };
    const rows = current.map((r) => [r.receipt_no, r.issue_date, r.status, r.client || "", r.amount || "", r.items || "", r.notes || ""].map(esc).join(","));
    const csv = ["receipt_no,issue_date,status,client,amount,items,notes", ...rows].join("\n");
    const download = (name: string, content: string, type: string) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([content], { type }));
      a.download = name; a.click(); URL.revokeObjectURL(a.href);
    };
    const memo = `<!doctype html><meta charset="utf-8"><title>Petal Steps filing memo ${period}</title>
      <style>body{font:14px Arial;max-width:760px;margin:40px auto;color:#332b2b}h1{text-align:center} .line{border-bottom:1px solid #777;display:inline-block;min-width:260px}</style>
      <h1>Petal Steps — Internal Filing Memo</h1>
      <p>Date: <span class="line">&nbsp;</span></p>
      <p>Period: <b>${period}</b></p>
      <p>Receipt exceptions were reviewed against the available receipt register. The attached ledger is the source for the period review.</p>
      <p>Gross registered valid receipts: <b>K${gross.toLocaleString()}</b></p>
      <p>Open exceptions at export: <b>${open.length}</b></p>
      <p>Missing or unverified receipt pages must not be reconstructed. Attach supporting evidence and record the verified resolution in the Compliance tab.</p>
      <p>Prepared by: <span class="line">&nbsp;</span></p><p>Signature: <span class="line">&nbsp;</span></p>`;
    download(`petalsteps-${period}-receipt-ledger.csv`, csv, "text/csv");
    download(`petalsteps-${period}-filing-memo.html`, memo, "text/html");
    toast.success("Filing ledger and memo downloaded");
  };

  const closePeriod = async () => {
    if (open.length && !(await ask({ title: "Close period with open exceptions?", body: `${open.length} exception(s) are unresolved. The period will remain reviewable, not approved.`, confirmLabel: "Save review" }))) return;
    try {
      await post("closeFilingPeriod", {
        period, status: open.length ? "review" : "approved", grossTurnover: gross,
        receiptCount: current.length, exceptionCount: open.length, calculatedTax: planningTax,
        taxMethod: "5% above K2,500 planning method", approvedBy: open.length ? "" : "Admin review",
      });
      toast.success(open.length ? "Period saved for review" : "Period approved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save period"); }
  };

  return (
    <>
      <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className="text-xs font-semibold text-stone-500">Filing period</label><input max={new Date().toISOString().slice(0, 7)} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={fieldCls} /></div>
        <button onClick={() => void load()} className="rounded-lg bg-stone-100 px-4 py-2 text-sm font-semibold text-stone-700">Refresh</button>
        <button onClick={() => void syncReceipts()} className="rounded-lg bg-stone-100 px-4 py-2 text-sm font-semibold text-stone-700">Sync issued receipts</button>
        <button onClick={exportFilingPack} className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-semibold text-white">Export filing pack</button>
      </div>
      {loading && <p className="text-sm text-stone-500">Loading compliance records…</p>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Kpi label="Registered receipts" value={current.length} />
        <Kpi label="Gross valid receipts" value={`K${gross.toLocaleString()}`} />
        <Kpi label="Open exceptions" value={open.length} warn={open.length > 0} />
        <Kpi label="Planning tax only" value={`K${planningTax.toLocaleString()}`} warn />
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        This is a preparation aid, not a ZRA filing decision. Confirm the amount calculated by TaxOnline or your accountant before payment.
      </div>
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h2 className="font-semibold text-stone-800">Register a physical or digital receipt</h2>
        {registeredReceipt && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status" aria-live="polite">
            <span aria-hidden="true">✓</span>
            <span><b>Receipt {registeredReceipt} was added.</b>{" "}
              {registeredEvidence ? "The register and attached evidence are saved." : "The receipt register is saved."}
            </span>
            <button type="button" onClick={() => setRegisteredReceipt("")} className="ml-auto text-xs font-semibold underline">Dismiss</button>
          </div>
        )}
        <form onSubmit={addReceipt} className="mt-3 grid gap-2 sm:grid-cols-3">
          <input required placeholder="Receipt no. e.g. 010" value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} className={fieldCls} />
          <input required max={today()} type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={fieldCls} />
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={fieldCls}><option value="valid">Valid sale</option><option value="unused">Unused</option><option value="void">Void</option><option value="reissued">Reissued</option><option value="needs_review">Needs review</option></select>
          <input placeholder="Customer (optional)" value={client} onChange={(e) => setClient(e.target.value)} className={fieldCls} />
          <input required min="0" step="0.01" type="number" inputMode="decimal" placeholder="Amount K" value={amount} onChange={(e) => setAmount(e.target.value)} className={fieldCls} />
          <input placeholder="Item description" value={items} onChange={(e) => setItems(e.target.value)} className={fieldCls} />
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setReceiptFile(e.target.files?.[0] || null)} className={fieldCls} />
          <button type="button" disabled={!receiptFile || ocrLoading || registering} onClick={() => void scanReceipt()} className="rounded-lg bg-stone-100 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-50">
            {ocrLoading ? "Scanning…" : "Scan receipt (draft)"}
          </button>
          {ocrText && <textarea readOnly value={ocrText} aria-label="OCR draft" className={`${fieldCls} min-h-24 sm:col-span-3`} />}
          <button disabled={registering} className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-3">
            {registering ? registerStep || "Saving…" : "Register receipt"}
          </button>
          {registering && <p className="flex items-center gap-2 text-sm text-stone-500 sm:col-span-3" role="status" aria-live="polite"><span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-rose-200 border-t-rose-500" aria-hidden="true" />Please keep this page open while the receipt is being saved.</p>}
        </form>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h2 className="font-semibold text-stone-800">Sequence and data-quality warnings</h2>
          {gaps.length > 0 && <p className="mt-2 text-sm text-amber-700">Missing within each receipt series: {gaps.join(", ")}</p>}
          {open.length === 0 && gaps.length === 0 ? <p className="mt-2 text-sm text-emerald-700">No open warnings for this period.</p> : null}
          <div className="mt-3 space-y-2">{open.map((e) => <div key={e.id} className="flex items-start justify-between gap-2 rounded-lg bg-amber-50 p-2 text-sm"><span><b>{e.receipt_no || "Period"}</b> · {e.type}: {e.details}</span><button onClick={() => void resolve(e)} className="shrink-0 rounded bg-white px-2 py-1 text-xs font-semibold text-emerald-700">Resolve</button></div>)}</div>
          <div className="mt-3 flex gap-2"><input value={exception} onChange={(e) => setException(e.target.value)} placeholder="Record a verified exception…" className={fieldCls} /><button onClick={() => void addException()} className="rounded-lg bg-stone-800 px-3 py-2 text-sm font-semibold text-white">Add</button></div>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          <h2 className="font-semibold text-stone-800">Monthly close</h2>
          <p className="mt-2 text-sm text-stone-500">Save a review when evidence is incomplete. Approve only after every exception is resolved.</p>
          <button onClick={() => void closePeriod()} className="mt-4 rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white">{open.length ? "Save period for review" : "Approve period"}</button>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <input placeholder="TaxOnline acknowledgement ref." value={ackRef} onChange={(e) => setAckRef(e.target.value)} className={fieldCls} />
            <input placeholder="Payment reference" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} className={fieldCls} />
            <input inputMode="numeric" placeholder="Actual TaxOnline amount K" value={actualTax} onChange={(e) => setActualTax(e.target.value)} className={fieldCls} />
          </div>
          <button
            onClick={async () => {
              if (open.length) { toast.error("Resolve all open exceptions before recording submission"); return; }
              if (!ackRef.trim() || !paymentRef.trim()) { toast.error("Enter both TaxOnline and payment references"); return; }
              if (!actualTax.trim() || !Number.isFinite(Number(actualTax)) || Number(actualTax) < 0) { toast.error("Enter the actual TaxOnline tax amount"); return; }
              try {
                await post("closeFilingPeriod", {
                  period, status: "submitted", grossTurnover: gross, receiptCount: current.length,
                  exceptionCount: open.length, calculatedTax: actualTax,
                  taxMethod: "TaxOnline confirmed", approvedBy: "Admin review", ackRef, paymentRef,
                });
                toast.success("Submission references recorded");
              } catch (e) { toast.error(e instanceof Error ? e.message : "Could not record submission"); }
            }}
            className="mt-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Record TaxOnline submission
          </button>
          <div className="mt-4 space-y-1 text-sm text-stone-600">{(data?.periods || []).filter((p) => p.period === period).map((p) => <p key={p.period}>Status: <b>{p.status}</b> · Last saved gross: K{Number(p.gross_turnover || 0).toLocaleString()}</p>)}</div>
        </div>
      </div>
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h2 className="font-semibold text-stone-800">Receipt evidence</h2>
        <p className="mt-2 text-sm text-stone-500">Replace a receipt photo if it is unclear or incorrect. The register record stays unchanged.</p>
        <div className="mt-3 space-y-2">
          {current.filter((r) => r.evidence_url).map((receipt) => (
            <div key={receipt.receipt_no} className="flex flex-wrap items-center gap-3 rounded-lg bg-stone-50 p-2 text-sm">
              <a href={receipt.evidence_url} target="_blank" rel="noreferrer" className="font-semibold text-rose-600 underline">Receipt {receipt.receipt_no}</a>
              <span className="text-stone-500">{receipt.issue_date} · {receipt.status}</span>
              <label className="ml-auto cursor-pointer rounded-lg bg-stone-800 px-3 py-1.5 text-xs font-semibold text-white">
                {evidenceSaving === receipt.receipt_no ? "Uploading…" : "Replace photo"}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={Boolean(evidenceSaving)} onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void replaceEvidence(receipt, file);
                  e.currentTarget.value = "";
                }} />
              </label>
            </div>
          ))}
          {!current.some((r) => r.evidence_url) && <p className="text-sm text-stone-400">No receipt photos are attached for this period.</p>}
        </div>
      </div>
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h2 className="font-semibold text-stone-800">Daily physical-book reconciliation</h2>
        <p className="mt-2 text-sm text-stone-500">Receipt total is calculated from valid receipts recorded for the selected date. Differences become exceptions; nothing is silently adjusted.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input max={today()} type="date" value={reconDate} onChange={(e) => setReconDate(e.target.value)} className={fieldCls} />
          <input readOnly value={`Receipt total K${reconReceipts.toLocaleString()}`} className={fieldCls} />
          <input inputMode="numeric" placeholder="Cash total K" value={cashTotal} onChange={(e) => setCashTotal(e.target.value)} className={fieldCls} />
          <input inputMode="numeric" placeholder="Mobile money total K" value={mobileMoneyTotal} onChange={(e) => setMobileMoneyTotal(e.target.value)} className={fieldCls} />
          <input inputMode="numeric" placeholder="Bank total K" value={bankTotal} onChange={(e) => setBankTotal(e.target.value)} className={fieldCls} />
          <input inputMode="numeric" placeholder="Outstanding balance K" value={outstandingTotal} onChange={(e) => setOutstandingTotal(e.target.value)} className={fieldCls} />
          <input placeholder="Notes/evidence reference" value={reconNotes} onChange={(e) => setReconNotes(e.target.value)} className={fieldCls} />
          <button onClick={() => void saveReconciliation()} className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-semibold text-white">Save daily close</button>
        </div>
        <div className="mt-3 space-y-1 text-sm text-stone-600">
          {(data?.reconciliations || []).filter((r) => r.period === period).slice(-5).map((r) => (
            <p key={`${r.date}-${r.receipt_total}`}>{r.date}: K{Number(r.receipt_total || 0).toLocaleString()} · {r.status} · difference K{Number(r.difference || 0).toLocaleString()}</p>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <h2 className="font-semibold text-stone-800">Backfill receipts for older sales</h2>
        <p className="mt-2 text-sm text-stone-600">These links do not change stock, revenue, or the original sale timestamp. Enter only a receipt verified against the physical book.</p>
        <input
          value={legacySearch}
          onChange={(e) => setLegacySearch(e.target.value)}
          placeholder="Search timestamp, SKU, size, or sale note…"
          aria-label="Search older sales missing receipt evidence"
          className={`${fieldCls} mt-3`}
        />
        <div className="mt-3 space-y-2">
          {shownLegacySales.slice(0, 20).map((sale) => (
            <div key={`${sale.ts}-${sale.model}-${sale.size}`} className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2 text-sm">
              <span className="min-w-0 flex-1"><b>{sale.ts}</b> · {sale.model} · EU {sale.size} · {sale.note}</span>
              <input
                aria-label={`Receipt for sale ${sale.ts}`}
                placeholder="Receipt no."
                className={`${fieldCls} max-w-36`}
                onKeyDown={(e) => { if (e.key === "Enter") void linkLegacySale(sale, e.currentTarget.value); }}
              />
            </div>
          ))}
          {!shownLegacySales.length && <p className="text-sm text-emerald-700">{legacySales.length ? "No matching older sales." : "No older sales are missing a receipt link."}</p>}
          {shownLegacySales.length > 20 && <p className="text-xs text-stone-500">Showing the first 20; refine your search to find the rest.</p>}
        </div>
      </div>
      </section>
      {dialog}
    </>
  );
}

function Kpi({ label, value, warn = false }: { label: string; value: string | number; warn?: boolean }) {
  return <div className={`rounded-xl border p-3 ${warn ? "border-amber-200 bg-amber-50" : "border-rose-100 bg-white"}`}><div className="text-xs text-stone-500">{label}</div><div className="mt-1 text-xl font-bold text-stone-800">{value}</div></div>;
}

async function prepareImage(file: File): Promise<{ type: string; data: string }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return { type: file.type, data: await fileData(file) };

  const maxSide = 1800;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return { type: file.type, data: await fileData(file) };
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let quality = 0.82;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > 3.5 * 1024 * 1024 && quality > 0.45) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  return {
    type: "image/jpeg",
    data: dataUrl.slice(dataUrl.indexOf(",") + 1),
  };
}

function fileData(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      resolve(value.includes(",") ? value.slice(value.indexOf(",") + 1) : value);
    };
    reader.onerror = () => reject(new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}
