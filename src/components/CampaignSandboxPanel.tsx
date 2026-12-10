"use client";

import { useMemo, useState } from "react";
import type { Product } from "@/lib/products";

type Shot = { sku: string; caption: string; camera: string; duration: number | "" };

export function CampaignSandboxPanel({ products }: { products: Product[] }) {
  const [title, setTitle] = useState("A little something new");
  const [message, setMessage] = useState("A mobile-first preview for your next WhatsApp Status or Lookbook idea.");
  const [picked, setPicked] = useState<string[]>([]);
  const [shots, setShots] = useState<Shot[]>([]);
  const [link, setLink] = useState("");
  const [status, setStatus] = useState("");

  const inStock = useMemo(() => products.filter((product) => !product.hidden && Object.values(product.stock).some((count) => count > 0)), [products]);
  const toggle = (id: string) => {
    if (picked.includes(id)) {
      setPicked((current) => current.filter((value) => value !== id));
      setShots((rows) => rows.filter((shot) => shot.sku !== id));
      return;
    }
    if (picked.length >= 4) return;
    setPicked((current) => [...current, id]);
    setShots((rows) => [...rows, { sku: id, caption: "", camera: "Slow close-up", duration: 4 }]);
  };
  const updateShot = (sku: string, field: keyof Omit<Shot, "sku">, value: string) => {
    setShots((rows) => rows.map((shot) => shot.sku === sku ? {
      ...shot,
      [field]: field === "duration"
        ? value === "" ? "" : Math.min(15, Math.max(2, Number(value) || 4))
        : value,
    } : shot));
  };
  const buildLink = async () => {
    setLink("");
    setStatus("");
    const response = await fetch("/api/admin/campaign-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, message, skus: picked, shots }),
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
        {shots.length > 0 && (
          <div className="mt-4 rounded-xl border border-violet-100 bg-violet-50/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-700">Shot storyboard</p>
              <span className="text-xs text-violet-600">Edit each shot before preview</span>
            </div>
            <div className="mt-3 space-y-3">
              {shots.map((shot, index) => {
                const product = products.find((item) => item.sku === shot.sku);
                return (
                  <div key={shot.sku} className="rounded-xl bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-stone-700">Shot {index + 1} · {product?.name || shot.sku}</p>
                      <button type="button" onClick={() => toggle(shot.sku)} className="text-xs font-semibold text-stone-400 hover:text-rose-600">remove</button>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_5rem]">
                      <input
                        value={shot.caption}
                        onChange={(e) => updateShot(shot.sku, "caption", e.target.value)}
                        maxLength={160}
                        placeholder="Caption for this shot"
                        aria-label={`Caption for shot ${index + 1}`}
                        className="rounded-lg border border-violet-100 px-3 py-2 text-sm outline-none focus:border-violet-300"
                      />
                      <input
                        value={shot.camera}
                        onChange={(e) => updateShot(shot.sku, "camera", e.target.value)}
                        maxLength={100}
                        placeholder="Camera movement"
                        aria-label={`Camera movement for shot ${index + 1}`}
                        className="rounded-lg border border-violet-100 px-3 py-2 text-sm outline-none focus:border-violet-300"
                      />
                      <label className="flex items-center gap-1 rounded-lg border border-violet-100 px-2 text-xs text-stone-500">
                        <input
                          type="number"
                          min={2}
                          max={15}
                          value={shot.duration}
                          onChange={(e) => updateShot(shot.sku, "duration", e.target.value)}
                          onBlur={() => {
                            if (shot.duration === "") updateShot(shot.sku, "duration", "4");
                          }}
                          aria-label={`Duration for shot ${index + 1}`}
                          className="w-full py-2 text-sm outline-none"
                        />
                        sec
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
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
