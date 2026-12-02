"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

type Entry = {
  id: string; date: string; period: string; type: string; category: string;
  payee?: string; purpose?: string; amount: string | number; payment_source?: string;
  status: string; receipt_url?: string; notes?: string;
};
type Reconciliation = {
  date: string; period: string; opening_balance: string; top_ups: string;
  expenses: string; returns: string; expected_balance: string;
  counted_balance: string; difference: string; status: string; notes?: string;
};
type Data = { entries: Entry[]; reconciliations: Reconciliation[] };

const fieldCls = "w-full rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";
const today = () => new Date().toISOString().slice(0, 10);

async function imagePayload(file: File) {
  const source = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
  if (!blob) throw new Error("Could not prepare receipt image");
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Could not read receipt image"));
    reader.readAsDataURL(blob);
  });
  return { type: "image/jpeg", data };
}

export function PettyCashPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState(today().slice(0, 7));
  const [date, setDate] = useState(today);
  const [type, setType] = useState("expense");
  const [category, setCategory] = useState("");
  const [payee, setPayee] = useState("");
  const [purpose, setPurpose] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentSource, setPaymentSource] = useState("petty cash");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [opening, setOpening] = useState("");
  const [counted, setCounted] = useState("");
  const [reconNotes, setReconNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/petty-cash", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not load petty cash");
      setData({ entries: json.entries || [], reconciliations: json.reconciliations || [] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load petty cash");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const post = async (action: string, fields: Record<string, string | number>) => {
    const res = await fetch("/api/admin/petty-cash", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, fields }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(json.error || "Petty cash write failed");
    await load();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let receiptUrl = "";
      if (file) {
        const upload = await fetch("/api/admin/upload-photo", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(await imagePayload(file)),
        });
        const json = await upload.json().catch(() => ({}));
        if (!upload.ok || !json.ok) throw new Error(json.error || "Could not upload receipt");
        receiptUrl = String(json.url);
      }
      await post("createPettyCash", {
        date, period, type, category, payee, purpose, amount: Number(amount),
        paymentSource, notes, receiptUrl, status: type === "expense" ? "submitted" : "submitted",
      });
      setCategory(""); setPayee(""); setPurpose(""); setAmount(""); setNotes(""); setFile(null);
      toast.success("Petty cash entry submitted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save petty cash");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (entry: Entry, status: string) => {
    try {
      await post("updatePettyCashStatus", { id: entry.id, status, approvedBy: "admin" });
      toast.success(`Entry ${status}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update entry");
    }
  };

  const reconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await post("recordPettyCashReconciliation", {
        date: today(), period, openingBalance: Number(opening), countedBalance: Number(counted), notes: reconNotes,
      });
      setOpening(""); setCounted(""); setReconNotes("");
      toast.success("Petty cash reconciliation saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not reconcile petty cash");
    }
  };

  const entries = data?.entries.filter((r) => r.period === period) || [];
  const query = search.trim().toLowerCase();
  const shown = entries.filter((r) => !query || [
    r.id, r.date, r.type, r.category, r.payee, r.purpose, r.status,
  ].some((v) => String(v || "").toLowerCase().includes(query)));
  const totals = useMemo(() => ({
    submitted: entries.filter((r) => ["submitted", "approved"].includes(r.status)).reduce((n, r) => n + (Number(r.amount) || 0), 0),
    paid: entries.filter((r) => ["paid", "reconciled"].includes(r.status)).reduce((n, r) => n + (Number(r.amount) || 0), 0),
  }), [entries]);

  if (loading) return <p className="rounded-xl bg-white p-5 text-sm text-stone-500">Loading petty cash…</p>;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold text-stone-800">Petty Cash</h2>
        <p className="text-sm text-stone-500">Record, approve, pay, and reconcile small cash expenses. Keep the physical cashbook and receipts as the source record.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">Period<input max={new Date().toISOString().slice(0, 7)} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className={fieldCls} /></label>
        <div className="rounded-xl border border-rose-100 bg-white p-3 text-sm"><b>Pending/approved</b><div className="mt-1 text-lg">K{totals.submitted.toFixed(2)}</div></div>
        <div className="rounded-xl border border-rose-100 bg-white p-3 text-sm"><b>Paid</b><div className="mt-1 text-lg">K{totals.paid.toFixed(2)}</div></div>
      </div>
      <form onSubmit={submit} className="grid gap-3 rounded-xl border border-rose-100 bg-rose-50/40 p-4 sm:grid-cols-3">
        <label className="text-sm">Date<input required max={today()} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Type<select value={type} onChange={(e) => setType(e.target.value)} className={fieldCls}><option value="expense">Expense</option><option value="top_up">Top-up</option><option value="return">Return</option><option value="adjustment">Adjustment</option></select></label>
        <label className="text-sm">Amount (ZMW)<input required min="0.01" step="0.01" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Category<input required placeholder="Transport, stationery…" value={category} onChange={(e) => setCategory(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Payee<input value={payee} onChange={(e) => setPayee(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Payment source<select value={paymentSource} onChange={(e) => setPaymentSource(e.target.value)} className={fieldCls}><option>petty cash</option><option>mobile money</option><option>bank</option></select></label>
        <label className="text-sm sm:col-span-2">Purpose<input required value={purpose} onChange={(e) => setPurpose(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Receipt photo{type === "expense" ? " *" : ""}<input required={type === "expense"} type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-xs" /></label>
        <label className="text-sm sm:col-span-3">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldCls} rows={2} /></label>
        <button disabled={saving} className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:w-fit">{saving ? "Saving…" : "Submit petty cash"}</button>
      </form>
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="flex flex-wrap gap-2"><input placeholder="Search entries…" value={search} onChange={(e) => setSearch(e.target.value)} className={`${fieldCls} min-w-56 flex-1`} /><button onClick={() => void load()} className="rounded-lg border px-3 py-2 text-sm">Refresh</button></div>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr className="border-b text-xs text-stone-500"><th className="p-2">Date</th><th className="p-2">Type/category</th><th className="p-2">Purpose</th><th className="p-2">Amount</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead><tbody>
          {shown.map((r) => <tr key={r.id} className="border-b last:border-0"><td className="p-2">{r.date}</td><td className="p-2">{r.type} · {r.category}</td><td className="p-2">{r.purpose || "—"} {r.receipt_url && <a className="ml-1 text-rose-600 underline" href={r.receipt_url} target="_blank" rel="noreferrer">receipt</a>}</td><td className="p-2">K{Number(r.amount).toFixed(2)}</td><td className="p-2 capitalize">{r.status}</td><td className="p-2">{r.status === "submitted" && <button onClick={() => void changeStatus(r, "approved")} className="mr-2 text-rose-600 underline">Approve</button>}{r.status === "approved" && <button onClick={() => void changeStatus(r, "paid")} className="mr-2 text-rose-600 underline">Mark paid</button>}{["submitted", "approved"].includes(r.status) && <button onClick={() => void changeStatus(r, "rejected")} className="text-stone-500 underline">Reject</button>}</td></tr>)}
        </tbody></table></div>
      </div>
      <form onSubmit={reconcile} className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:grid-cols-4">
        <h3 className="font-semibold sm:col-span-4">Cash count reconciliation</h3>
        <label className="text-sm">Opening balance<input required min="0" step="0.01" type="number" value={opening} onChange={(e) => setOpening(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm">Counted balance<input required min="0" step="0.01" type="number" value={counted} onChange={(e) => setCounted(e.target.value)} className={fieldCls} /></label>
        <label className="text-sm sm:col-span-2">Notes<input value={reconNotes} onChange={(e) => setReconNotes(e.target.value)} className={fieldCls} /></label>
        <button className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-semibold text-white sm:w-fit">Save reconciliation</button>
      </form>
      <div className="text-xs text-stone-500">Entries are append-only in the sheet. Use Reject or Void rather than deleting a record.</div>
    </section>
  );
}
