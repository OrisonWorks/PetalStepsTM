import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { revalidateTag } from "next/cache";
import { ADMIN_COOKIE, cookieAuthed } from "@/lib/admin-auth";
import { text } from "@/lib/validation";

export async function POST(req: Request) {
  const store = await cookies();
  if (!cookieAuthed(store.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = process.env.STOCK_WRITER_URL;
  const token = process.env.STOCK_WRITER_TOKEN;
  if (!url || !token) {
    return NextResponse.json({ ok: false, error: "Stock writer not configured" }, { status: 503 });
  }
  const { sku, size, delta, set, action, undo, undoAction, targetTs, targetNote, receiptNo } = await req.json().catch(() => ({}));
  const sizeNum = Number(size);
  if (!text(sku, 80, true) || !Number.isInteger(sizeNum) || sizeNum < 35 || sizeNum > 45) {
    return NextResponse.json({ ok: false, error: "sku and a valid EU size (35–45) are required" }, { status: 400 });
  }
  const allowedAction = action === "remove" || action === "voidSale" || action === "restoreSale" ? action : undefined;
  if (action && !allowedAction) return NextResponse.json({ ok: false, error: "unsupported stock action" }, { status: 400 });
  if (["voidSale", "restoreSale"].includes(action) && (!text(targetTs, 80, true) || !text(targetNote, 500, true))) {
    return NextResponse.json({ ok: false, error: "target sale details are required" }, { status: 400 });
  }
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        model: sku,
        size: sizeNum,
        delta,
        set,
        action: allowedAction,
        targetTs: action === "voidSale" || action === "restoreSale" ? targetTs : undefined,
        targetNote: action === "voidSale" || action === "restoreSale" ? targetNote : undefined,
        undo: undo === true,
        undoAction: undoAction === "remove" ? "remove" : undefined,
        receiptNo: typeof receiptNo === "string" ? receiptNo.trim() : undefined,
      }),
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return NextResponse.json(
        { ok: false, error: data.error || `Stock writer ${res.status}` },
        { status: 502 }
      );
    }
    revalidateTag("products");
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json({ ok: false, error: `Stock writer unreachable: ${err}` }, { status: 502 });
  }
}
