"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";

const fieldCls = "w-full rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300";
type CalendarEntry = {
  id: string; obligation: string; authority: string; frequency: string;
  due_date: string; applies: string; owner: string; status: string;
  notes?: string; evidence_url?: string;
};

const emptyCalendar = {
  id: "", obligation: "", authority: "", frequency: "monthly", dueDate: "",
  applies: true, owner: "", status: "open", notes: "", evidenceUrl: "",
};

export function DigestPanel() {
  const { ask, dialog } = useConfirm();
  const [emails, setEmails] = useState("");
  const [dailyEnabled, setDailyEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [entry, setEntry] = useState(emptyCalendar);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/digest", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not load digest settings");
      setEmails(String(json.reportEmails || ""));
      setDailyEnabled(Boolean(json.dailyEnabled));
      setCalendar(Array.isArray(json.calendar) ? json.calendar : []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load digest settings");
    } finally {
      setLoading(false);
    }
  };

  const saveCalendarEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsertComplianceCalendar", fields: entry }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not save calendar entry");
      setEntry(emptyCalendar);
      await load();
      toast.success("Compliance calendar entry saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save calendar entry");
    } finally {
      setSaving(false);
    }
  };

  const editCalendar = (item: CalendarEntry) => setEntry({
    id: item.id,
    obligation: item.obligation,
    authority: item.authority,
    frequency: item.frequency,
    dueDate: item.due_date.slice(0, 10),
    applies: item.applies !== "no",
    owner: item.owner || "",
    status: item.status || "open",
    notes: item.notes || "",
    evidenceUrl: item.evidence_url || "",
  });

  useEffect(() => { void load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "updateDigestSettings", fields: { emails, dailyEnabled } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not save digest settings");
      setEmails(String(json.reportEmails || emails));
      setDailyEnabled(Boolean(json.dailyEnabled));
      toast.success("Digest settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save digest settings");
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    if (!(await ask({
      title: "Send a digest test email?",
      body: "This sends a real email to every configured recipient.",
      confirmLabel: "Send test",
    }))) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sendDigestTest", fields: {} }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not send digest test");
      toast.success(`Test sent to ${json.reportEmails}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send digest test");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Sales digest</h2>
          <p className="mt-1 text-sm text-stone-500">
            Configure daily sales emails without opening Apps Script. Separate addresses with commas.
          </p>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-white p-4">
          {loading ? <p className="text-sm text-stone-500">Loading digest settings…</p> : (
            <div className="space-y-4">
              <label className="block text-sm font-semibold text-stone-700">
                Recipients
                <input
                  value={emails}
                  onChange={(e) => setEmails(e.target.value)}
                  placeholder="name@example.com,other@example.com"
                  className={`${fieldCls} mt-1`}
                  autoComplete="email"
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" checked={dailyEnabled} onChange={(e) => setDailyEnabled(e.target.checked)} />
                Send the daily digest automatically at about 21:00
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {saving ? "Saving…" : "Save digest settings"}
                </button>
                <button type="button" disabled={saving} onClick={() => void sendTest()} className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  Send test email
                </button>
              </div>
              <p className="text-xs text-stone-500">
                The test sends a real email. Saving replaces the `REPORT_EMAILS` setting and enables or disables the daily trigger.
              </p>
            </div>
          )}
        </div>
      </section>
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Compliance calendar</h2>
          <p className="mt-1 text-sm text-stone-500">
            Track NAPSA, PAYE, ZRA, NHIMA, PACRA, permit, and other obligations. Upcoming and overdue open items are included in digest emails; filing still happens in the official portal.
          </p>
        </div>
        <form onSubmit={saveCalendarEntry} className="grid gap-2 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <input required value={entry.obligation} onChange={(e) => setEntry({ ...entry, obligation: e.target.value })} placeholder="Obligation (e.g. NAPSA)" className={fieldCls} />
          <input value={entry.authority} onChange={(e) => setEntry({ ...entry, authority: e.target.value })} placeholder="Authority (e.g. NAPSA)" className={fieldCls} />
          <select value={entry.frequency} onChange={(e) => setEntry({ ...entry, frequency: e.target.value })} className={fieldCls}>
            <option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option><option value="once-off">Once-off</option>
          </select>
          <input required type="date" value={entry.dueDate} onChange={(e) => setEntry({ ...entry, dueDate: e.target.value })} className={fieldCls} aria-label="Due date" />
          <input value={entry.owner} onChange={(e) => setEntry({ ...entry, owner: e.target.value })} placeholder="Owner/reviewer" className={fieldCls} />
          <select value={entry.status} onChange={(e) => setEntry({ ...entry, status: e.target.value })} className={fieldCls}>
            <option value="open">Open</option><option value="filed">Filed</option><option value="not_applicable">Not applicable</option>
          </select>
          <input value={entry.evidenceUrl} onChange={(e) => setEntry({ ...entry, evidenceUrl: e.target.value })} placeholder="Evidence URL (optional)" type="url" className={fieldCls} />
          <label className="flex items-center gap-2 px-1 text-sm text-stone-700"><input type="checkbox" checked={entry.applies} onChange={(e) => setEntry({ ...entry, applies: e.target.checked })} /> Applies to Petal Steps</label>
          <textarea value={entry.notes} onChange={(e) => setEntry({ ...entry, notes: e.target.value })} placeholder="Notes, portal, accountant instruction…" className={`${fieldCls} sm:col-span-2 lg:col-span-3`} rows={2} />
          <button disabled={saving} className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{entry.id ? "Update obligation" : "Add obligation"}</button>
          {entry.id && <button type="button" onClick={() => setEntry(emptyCalendar)} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-stone-600">Cancel edit</button>}
        </form>
        <div className="overflow-x-auto rounded-2xl border border-rose-100 bg-white p-4">
          {!calendar.length ? <p className="text-sm text-stone-400">No calendar entries yet. Add the obligations your accountant confirms apply.</p> : (
            <table className="min-w-[760px] w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wide text-stone-400"><th className="pb-2">Obligation</th><th className="pb-2">Authority</th><th className="pb-2">Due</th><th className="pb-2">Owner</th><th className="pb-2">Status</th><th className="pb-2 text-right">Action</th></tr></thead>
              <tbody>{[...calendar].sort((a, b) => a.due_date.localeCompare(b.due_date)).map((item) => {
                const overdue = item.status === "open" && item.due_date.slice(0, 10) < new Date().toISOString().slice(0, 10);
                return <tr key={item.id} className="border-t border-rose-50">
                  <td className="py-2 font-semibold">{item.obligation}</td><td className="py-2 text-stone-500">{item.authority || "—"}</td>
                  <td className={`py-2 ${overdue ? "font-bold text-red-600" : "text-stone-600"}`}>{overdue ? "Overdue · " : ""}{item.due_date.slice(0, 10)}</td>
                  <td className="py-2 text-stone-500">{item.owner || "—"}</td><td className="py-2 capitalize text-stone-600">{item.status.replace("_", " ")}</td>
                  <td className="py-2 text-right"><button type="button" onClick={() => editCalendar(item)} className="font-semibold text-rose-500">Edit</button></td>
                </tr>;
              })}</tbody>
            </table>
          )}
        </div>
      </section>
      {dialog}
    </>
  );
}
