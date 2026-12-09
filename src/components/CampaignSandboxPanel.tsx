"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/products";

export function CampaignSandboxPanel({ products }: { products: Product[] }) {
  const [title, setTitle] = useState("A little something new");
  const [message, setMessage] = useState("A mobile-first preview for your next WhatsApp Status or Lookbook idea.");
  const [picked, setPicked] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [status, setStatus] = useState("");

  const inStock = useMemo(() => products.filter((product) => !product.hidden && Object.values(product.stock).some((count) => count > 0)), [products]);
  const toggle = (id: string) => {
    setPicked((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length < 4
          ? [...current, id]
          : current
    );
  };
  const buildLink = async () => {
    setLink("");
    setStatus("");
    const response = await fetch("/api/admin/campaign-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, message, skus: picked }),
    }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    if (data?.ok && data.previewUrl) {
      setLink(data.previewUrl);
      return;
    }
    setStatus(data?.error || "Could not build the preview link. Try again.");
  };
  const copyLink = async () => {
    if (!link) return;
    await navigator.clipboard?.writeText(link);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-rose-100 bg-white p-4">
        <h2 className="font-semibold text-stone-800">Campaign sandbox</h2>
        <p className="mt-1 text-xs text-stone-500">Build a phone-sized draft, playtest it, and share the preview link. Nothing here publishes, messages customers, or changes stock.</p>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Campaign title" aria-label="Campaign title" className="mt-3 w-full rounded-lg border border-rose-100 px-3 py-2 text-sm outline-none focus:border-rose-300" />
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={3} placeholder="Campaign message" aria-label="Campaign message" className="mt-2 w-full resize-y rounded-lg border border-rose-100 px-3 py-2 text-sm outline-none focus:border-rose-300" />
        <p className="mt-3 text-xs font-semibold text-stone-500">Feature up to 4 in-stock styles:</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {inStock.map((product) => (
            <button key={product.sku} type="button" onClick={() => toggle(product.sku)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${picked.includes(product.sku) ? "border-rose-400 bg-rose-50 text-rose-600" : "border-stone-200 text-stone-500 hover:border-rose-200"}`}>
              {product.name}
            </button>
          ))}
        </div>
        <button type="button" onClick={buildLink} className="mt-4 rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600">Build preview link</button>
        {status && <p role="alert" className="mt-2 text-sm font-semibold text-rose-700">{status}</p>}
      </div>
      {link && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-800">Draft preview ready</p>
          <p className="mt-1 break-all text-xs text-emerald-700">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={link} target="_blank" rel="noreferrer" className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Open preview</a>
            <button type="button" onClick={copyLink} className="rounded-lg border border-emerald-300 px-4 py-2 text-sm font-semibold text-emerald-800">Copy link</button>
          </div>
        </div>
      )}
    </div>
  );
}
