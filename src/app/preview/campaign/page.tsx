import Image from "next/image";
import Link from "next/link";
import { getProducts } from "@/lib/sheet-products";
import { toClientProduct } from "@/lib/products";
import { campaignPreviewToken } from "@/lib/campaign-preview";
import { CampaignShotPlaytest } from "@/components/CampaignShotPlaytest";

type Shot = { item: string; caption: string; camera: string; duration: number };
type Props = { searchParams: Promise<{ title?: string; message?: string; items?: string; shots?: string; version?: string }> };

export default async function CampaignPreview({ searchParams }: Props) {
  const params = await searchParams;
  const title = params.title?.slice(0, 100) || "Petal Steps preview";
  const message = params.message?.slice(0, 300) || "A draft campaign preview.";
  const requested = new Set((params.items || "").split(",").filter(Boolean));
  const legacy = !params.version;
  let shots: Shot[] = [];
  try {
    const parsed = params.shots ? JSON.parse(params.shots) : [];
    if (Array.isArray(parsed)) {
      shots = parsed
        .filter((shot): shot is Shot => shot && typeof shot.item === "string")
        .slice(0, 4)
        .map((shot) => ({
          item: shot.item,
          caption: String(shot.caption || "Petal Steps style").slice(0, 160),
          camera: String(shot.camera || "Slow close-up").slice(0, 100),
          duration: Math.min(15, Math.max(2, Number(shot.duration) || 4)),
        }));
    }
  } catch {
    shots = [];
  }
  const { products } = await getProducts();
  const selectedSource = products
    .filter((product) => requested.has(campaignPreviewToken(product.sku)) || (legacy && requested.has(product.sku)))
    .slice(0, 4);
  const selected = selectedSource.map(toClientProduct);
  const selectedByToken = new Map(selectedSource.map((product, index) => [campaignPreviewToken(product.sku), selected[index]]));
  const storyboard = shots
    .map((shot) => ({ shot, product: selectedByToken.get(shot.item) }))
    .filter((entry): entry is { shot: Shot; product: (typeof selected)[number] } => Boolean(entry.product));

  return (
    <main className="min-h-screen bg-stone-100 px-4 py-8">
      <div className="mx-auto max-w-md overflow-hidden rounded-[2rem] border border-stone-200 bg-white shadow-xl">
        <div className="bg-rose-500 px-6 pb-8 pt-10 text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-100">Petal Steps draft</p>
          <h1 className="mt-3 font-serif text-3xl font-semibold">{title}</h1>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-rose-50">{message}</p>
        </div>
        <div className="space-y-4 p-4">
          {selected.length ? selected.map((product) => (
            <article key={product.id} className="flex gap-3 rounded-2xl border border-rose-100 p-2">
              <Image src={product.img} alt={product.name} width={112} height={112} className="h-28 w-28 rounded-xl object-cover" />
              <div className="min-w-0 py-1">
                <h2 className="font-semibold text-stone-800">{product.name}</h2>
                <p className="mt-1 text-xs text-stone-500">{product.color}</p>
                <p className="mt-2 font-semibold text-rose-600">K{product.price.toLocaleString()}</p>
                <p className="mt-1 text-xs text-stone-400">Confirm size availability on WhatsApp</p>
              </div>
            </article>
          )) : (
            <p className="rounded-xl bg-stone-50 p-4 text-sm text-stone-500">No live styles were selected for this draft.</p>
          )}
          {storyboard.length > 0 && (
            <>
              <CampaignShotPlaytest shots={storyboard} />
              <section className="rounded-2xl border border-violet-100 bg-violet-50/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-700">Draft storyboard</p>
                <div className="mt-3 space-y-2">
                  {storyboard.map(({ shot, product }, index) => (
                    <article key={`${shot.item}-${index}`} className="rounded-xl bg-white p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-stone-700">Shot {index + 1} · {shot.duration}s</p>
                        <span className="text-[10px] font-semibold text-violet-600">{shot.camera}</span>
                      </div>
                      <p className="mt-1 text-sm text-stone-800">{shot.caption}</p>
                      <p className="mt-1 text-xs text-stone-400">{product.name}</p>
                    </article>
                  ))}
                </div>
              </section>
            </>
          )}
          <Link href="/#shop" className="block rounded-xl bg-stone-900 px-4 py-3 text-center text-sm font-semibold text-white">Continue to the live shop</Link>
          <p className="text-center text-xs text-stone-400">Draft preview only · no order or stock change was created.</p>
        </div>
      </div>
    </main>
  );
}
