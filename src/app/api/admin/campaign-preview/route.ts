import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getProducts } from "@/lib/sheet-products";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { campaignPreviewToken } from "@/lib/campaign-preview";
import { text } from "@/lib/validation";

export async function POST(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.CAMPAIGN_PREVIEW_SECRET) {
    return NextResponse.json({ ok: false, error: "Campaign preview secret is not configured" }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const title = text(body.title, 100, false) || "Petal Steps preview";
  const message = text(body.message, 300, false) || "A draft campaign preview.";
  const skus: string[] = Array.isArray(body.skus)
    ? body.skus.filter((sku: unknown): sku is string => typeof sku === "string").map((sku: string) => sku.trim()).slice(0, 4)
    : [];
  const requestedShots: Array<Record<string, unknown>> = Array.isArray(body.shots)
    ? body.shots.filter((shot: unknown): shot is Record<string, unknown> => Boolean(shot) && typeof shot === "object" && !Array.isArray(shot)).slice(0, 4)
    : [];
  const { products } = await getProducts(true);
  const publicProducts = products.filter((product) => !product.hidden && Object.values(product.stock).some((count) => count > 0));
  const allowed = new Set(publicProducts.map((product) => product.sku));
  const selected = skus.filter((sku: string) => allowed.has(sku));
  const selectedItems = selected.length ? selected : publicProducts.slice(0, 4).map((product) => product.sku);
  const items = selectedItems.map(campaignPreviewToken);
  const shots = selectedItems.map((sku, index) => {
    const source = requestedShots.find((shot) => shot.sku === sku) || requestedShots[index] || {};
    const caption = text(source.caption, 160, false) || publicProducts.find((product) => product.sku === sku)?.name || "Petal Steps style";
    const camera = text(source.camera, 100, false) || "Slow close-up";
    const duration = Math.min(15, Math.max(2, Number(source.duration) || 4));
    return { item: campaignPreviewToken(sku), caption, camera, duration };
  });
  const url = new URL("/preview/campaign", req.url);
  url.searchParams.set("title", title);
  url.searchParams.set("message", message);
  url.searchParams.set("items", items.join(","));
  url.searchParams.set("shots", JSON.stringify(shots));
  url.searchParams.set("version", "2");
  return NextResponse.json({ ok: true, previewUrl: url.toString() });
}
