"use client";

import Image from "next/image";
import { useState } from "react";
import type { ClientProduct } from "@/lib/products";

type PlaytestShot = {
  shot: {
    item: string;
    caption: string;
    camera: string;
    duration: number;
  };
  product: ClientProduct;
};

export function CampaignShotPlaytest({ shots }: { shots: PlaytestShot[] }) {
  const [active, setActive] = useState(0);
  const current = shots[active];

  if (!current) return null;

  const move = (direction: -1 | 1) => {
    setActive((index) => (index + direction + shots.length) % shots.length);
  };

  const downloadManifest = () => {
    const manifest = {
      schemaVersion: 1,
      type: "petal-steps-campaign-shot-manifest",
      status: "draft",
      shots: shots.map(({ shot, product }, index) => ({
        order: index + 1,
        product: {
          ref: shot.item,
          name: product.name,
          image: product.img,
        },
        caption: shot.caption,
        camera: shot.camera,
        duration: shot.duration,
      })),
    };
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "petal-steps-shot-manifest.json";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-2xl border border-rose-100 bg-stone-950 p-3 text-white" aria-label="Storyboard visual playtest">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-rose-300">Visual playtest</p>
          <p className="mt-1 text-xs text-stone-400">Draft storyboard · {shots.length} shots</p>
        </div>
        <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold text-rose-200">
          Shot {active + 1}/{shots.length}
        </span>
      </div>
      <div className="mt-3 overflow-hidden rounded-xl bg-stone-800">
        <Image
          src={current.product.img}
          alt={current.product.name}
          width={640}
          height={640}
          className="aspect-square w-full object-cover"
          priority={active === 0}
        />
        <div className="space-y-2 p-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-rose-200">{current.product.name}</span>
            <span className="text-stone-400">{current.shot.duration}s</span>
          </div>
          <p className="text-sm leading-5 text-white">{current.shot.caption}</p>
          <p className="text-xs text-stone-400">Camera: {current.shot.camera}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => move(-1)}
          className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10"
          aria-label="Previous storyboard shot"
        >
          Previous
        </button>
        <div className="flex gap-1.5" aria-label="Storyboard shot selector">
          {shots.map((entry, index) => (
            <button
              key={`${entry.product.id}-${index}`}
              type="button"
              onClick={() => setActive(index)}
              className={`h-2 w-2 rounded-full ${index === active ? "bg-rose-300" : "bg-white/25"}`}
              aria-label={`Show shot ${index + 1}`}
              aria-current={index === active ? "step" : undefined}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => move(1)}
          className="rounded-lg bg-rose-500 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-400"
          aria-label="Next storyboard shot"
        >
          Next
        </button>
      </div>
      <button
        type="button"
        onClick={downloadManifest}
        className="mt-3 w-full rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-stone-200 hover:bg-white/10"
      >
        Download provider-neutral shot manifest
      </button>
      <p className="mt-3 text-center text-[10px] text-stone-500" aria-live="polite">
        Draft manifest only · choose a renderer separately; nothing is published or sent
      </p>
    </section>
  );
}
