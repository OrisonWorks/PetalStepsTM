import Image from "next/image";
import Link from "next/link";
import { getProducts } from "@/lib/sheet-products";
import { toClientProduct } from "@/lib/products";
import { campaignPreviewToken } from "@/lib/campaign-preview";

type Props = { searchParams: Promise<{ title?: string; message?: string; items?: string; version?: string }> };

export default async function CampaignPreview({ searchParams }: Props) {
  const params = await searchParams;
  const title = params.title?.slice(0, 100) || "Petal Steps preview";
  const message = params.message?.slice(0, 300) || "A draft campaign preview.";
  const requested = new Set((params.items || "").split(",").filter(Boolean));
  const legacy = !params.version;
  const { products } = await getProducts();
  const selected = products
    .filter((product) => requested.has(campaignPreviewToken(product.sku)) || (legacy && requested.has(product.sku)))
    .slice(0, 4)
    .map(toClientProduct);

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
          <Link href="/#shop" className="block rounded-xl bg-stone-900 px-4 py-3 text-center text-sm font-semibold text-white">Continue to the live shop</Link>
          <p className="text-center text-xs text-stone-400">Draft preview only · no order or stock change was created.</p>
        </div>
      </div>
    </main>
  );
}
