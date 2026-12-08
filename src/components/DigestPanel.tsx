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
type MarketBriefEntry = {
  id: string; channel: string; topic: string; source_url: string; title: string;
  insight: string; content_angle?: string; status: string; observed_date: string;
};
type MarketBriefSummary = {
  days: number; total: number; newCount: number; approvedCount: number;
  localSignals: number; channels: { name: string; count: number }[];
  topics: { name: string; count: number }[];
  highlights: { title: string; channel: string; insight: string; angle: string; source_url: string; status: string }[];
};

const emptyCalendar = {
  id: "", obligation: "", authority: "", frequency: "monthly", dueDate: "",
  applies: true, owner: "", status: "open", notes: "", evidenceUrl: "",
};
const emptyBrief = {
  id: "", channel: "youtube", topic: "", sourceUrl: "", title: "",
  insight: "", contentAngle: "", status: "new",
  observedDate: new Date().toISOString().slice(0, 10),
};

export function DigestPanel() {
  const { ask, dialog } = useConfirm();
  const [emails, setEmails] = useState("");
  const [dailyEnabled, setDailyEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const [entry, setEntry] = useState(emptyCalendar);
  const [marketBrief, setMarketBrief] = useState<MarketBriefEntry[]>([]);
  const [brief, setBrief] = useState(emptyBrief);
  const [marketEnabled, setMarketEnabled] = useState(false);
  const [marketConfigured, setMarketConfigured] = useState(false);
  const [marketTopics, setMarketTopics] = useState<string[]>([]);
  const [refreshingMarket, setRefreshingMarket] = useState(false);
  const [marketSummary, setMarketSummary] = useState<MarketBriefSummary | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/digest", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not load digest settings");
      setEmails(String(json.reportEmails || ""));
      setDailyEnabled(Boolean(json.dailyEnabled));
      setCalendar(Array.isArray(json.calendar) ? json.calendar : []);
      setMarketBrief(Array.isArray(json.marketBrief) ? json.marketBrief : []);
      setMarketEnabled(Boolean(json.marketBriefSettings?.enabled));
      setMarketConfigured(Boolean(json.marketBriefSettings?.configured));
      setMarketTopics(Array.isArray(json.marketBriefSettings?.topics) ? json.marketBriefSettings.topics : []);
      setMarketSummary(json.marketBriefSummary || null);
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

  const saveMarketBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsertMarketBrief", fields: brief }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not save market brief");
      setBrief(emptyBrief);
      await load();
      toast.success("Market brief finding saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save market brief");
    } finally {
      setSaving(false);
    }
  };

  const editMarketBrief = (item: MarketBriefEntry) => setBrief({
    id: item.id,
    channel: item.channel,
    topic: item.topic,
    sourceUrl: item.source_url,
    title: item.title,
    insight: item.insight,
    contentAngle: item.content_angle || "",
    status: item.status || "new",
    observedDate: item.observed_date.slice(0, 10),
  });

  const saveMarketSettings = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "updateMarketBriefSettings",
          fields: { enabled: marketEnabled, topics: marketTopics },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not save market brief settings");
      toast.success("Market brief automation settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save market brief settings");
    } finally {
      setSaving(false);
    }
  };

  const refreshMarket = async () => {
    setRefreshingMarket(true);
    try {
      const res = await fetch("/api/admin/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refreshMarketBrief", fields: {} }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Could not refresh market brief");
      await load();
      toast.success(`Market brief refreshed: ${json.added || 0} new findings`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not refresh market brief");
    } finally {
      setRefreshingMarket(false);
    }
  };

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
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-stone-800">Market brief</h2>
          <p className="mt-1 text-sm text-stone-500">
            Record public Reddit, YouTube, TikTok, or other research with a source link. Findings are included in digest emails; review and approve every content angle before publishing.
          </p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-stone-800">Automatic public research</h3>
              <p className="text-xs text-stone-500">{marketConfigured ? "Monid API key configured in Apps Script." : "Add MONID_API_KEY to Apps Script properties before enabling."}</p>
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-700"><input type="checkbox" checked={marketEnabled} onChange={(e) => setMarketEnabled(e.target.checked)} disabled={!marketConfigured} /> Run daily at about 06:00</label>
          </div>
          <label className="block text-sm font-semibold text-stone-700">Search topics
            <textarea value={marketTopics.join("\n")} onChange={(e) => setMarketTopics(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))} className={`${fieldCls} mt-1`} rows={3} placeholder="One public-research topic per line" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={saving || !marketConfigured} onClick={() => void saveMarketSettings()} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save automation settings</button>
            <button type="button" disabled={refreshingMarket || !marketConfigured} onClick={() => void refreshMarket()} className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{refreshingMarket ? "Refreshing…" : "Refresh public sources now"}</button>
          </div>
          <p className="text-xs text-stone-500">Uses Monid’s public free endpoints for Reddit, YouTube, and TikTok. Results are saved as New and require review; no private data or automatic publishing is used.</p>
        </div>
        {marketSummary && (
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3">
            <div>
              <h3 className="font-semibold text-stone-800">Zambia market insight summary</h3>
              <p className="text-xs text-stone-500">A source-linked aggregation of recent public findings; it is directional research, not verified market statistics.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-white p-3"><div className="text-xs text-stone-500">Findings</div><div className="text-xl font-bold text-stone-800">{marketSummary.total}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-xs text-stone-500">New / approved</div><div className="text-xl font-bold text-stone-800">{marketSummary.newCount} / {marketSummary.approvedCount}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-xs text-stone-500">Zambia signals</div><div className="text-xl font-bold text-stone-800">{marketSummary.localSignals}</div></div>
              <div className="rounded-xl bg-white p-3"><div className="text-xs text-stone-500">Channels</div><div className="text-xl font-bold text-stone-800">{marketSummary.channels.length}</div></div>
            </div>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div><div className="font-semibold text-stone-700">Leading topics</div><p className="mt-1 text-stone-600">{marketSummary.topics.slice(0, 5).map((x) => `${x.name} (${x.count})`).join(" · ") || "No topics yet"}</p></div>
              <div><div className="font-semibold text-stone-700">Source mix</div><p className="mt-1 text-stone-600">{marketSummary.channels.map((x) => `${x.name} (${x.count})`).join(" · ") || "No sources yet"}</p></div>
            </div>
            {marketSummary.highlights.length > 0 && <div><div className="font-semibold text-stone-700">Recent highlights</div><ul className="mt-1 space-y-1 text-sm text-stone-600">{marketSummary.highlights.slice(0, 3).map((x) => <li key={x.source_url}>• <a href={x.source_url} target="_blank" rel="noreferrer" className="font-semibold text-indigo-700 underline">{x.title}</a>{x.angle ? ` — ${x.angle}` : ""}</li>)}</ul></div>}
          </div>
        )}
        <form onSubmit={saveMarketBrief} className="grid gap-2 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <select value={brief.channel} onChange={(e) => setBrief({ ...brief, channel: e.target.value })} className={fieldCls} aria-label="Research channel">
            <option value="youtube">YouTube</option><option value="tiktok">TikTok</option><option value="reddit">Reddit</option><option value="other">Other</option>
          </select>
          <input required value={brief.topic} onChange={(e) => setBrief({ ...brief, topic: e.target.value })} placeholder="Topic or search theme" className={fieldCls} />
          <input required type="date" value={brief.observedDate} onChange={(e) => setBrief({ ...brief, observedDate: e.target.value })} className={fieldCls} aria-label="Observed date" />
          <input required type="url" value={brief.sourceUrl} onChange={(e) => setBrief({ ...brief, sourceUrl: e.target.value })} placeholder="Public source URL" className={fieldCls} />
          <input required value={brief.title} onChange={(e) => setBrief({ ...brief, title: e.target.value })} placeholder="Finding title" className={`${fieldCls} sm:col-span-2`} />
          <select value={brief.status} onChange={(e) => setBrief({ ...brief, status: e.target.value })} className={fieldCls}>
            <option value="new">New — needs review</option><option value="approved">Approved for planning</option><option value="archived">Archived</option>
          </select>
          <textarea required value={brief.insight} onChange={(e) => setBrief({ ...brief, insight: e.target.value })} placeholder="What did you learn?" className={`${fieldCls} sm:col-span-2`} rows={3} />
          <textarea value={brief.contentAngle} onChange={(e) => setBrief({ ...brief, contentAngle: e.target.value })} placeholder="Suggested content angle (optional)" className={`${fieldCls} sm:col-span-2`} rows={3} />
          <button disabled={saving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{brief.id ? "Update finding" : "Add finding"}</button>
          {brief.id && <button type="button" onClick={() => setBrief(emptyBrief)} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-stone-600">Cancel edit</button>}
        </form>
        <div className="overflow-x-auto rounded-2xl border border-rose-100 bg-white p-4">
          {!marketBrief.length ? <p className="text-sm text-stone-400">No market findings yet. Add public research with its source link.</p> : (
            <table className="min-w-[900px] w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wide text-stone-400"><th className="pb-2">Finding</th><th className="pb-2">Channel</th><th className="pb-2">Observed</th><th className="pb-2">Status</th><th className="pb-2 text-right">Action</th></tr></thead>
              <tbody>{[...marketBrief].sort((a, b) => b.observed_date.localeCompare(a.observed_date)).map((item) => (
                <tr key={item.id} className="border-t border-rose-50 align-top">
                  <td className="py-2"><a href={item.source_url} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">{item.title}</a><div className="mt-1 text-stone-500">{item.insight}</div></td>
                  <td className="py-2 uppercase text-stone-500">{item.channel}</td><td className="py-2 text-stone-500">{item.observed_date.slice(0, 10)}</td>
                  <td className="py-2 capitalize text-stone-600">{item.status}</td><td className="py-2 text-right"><button type="button" onClick={() => editMarketBrief(item)} className="font-semibold text-rose-500">Edit</button></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      </section>
      {dialog}
    </>
  );
}
