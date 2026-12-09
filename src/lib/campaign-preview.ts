import { createHmac } from "crypto";

export function campaignPreviewToken(sku: string): string {
  const secret = process.env.CAMPAIGN_PREVIEW_SECRET;
  if (!secret) return "";
  return createHmac("sha256", secret).update(`petal-campaign-v1:${sku}`).digest("hex");
}
