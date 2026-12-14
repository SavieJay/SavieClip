import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { brandKits } from "@/db/schema";
import { CAPTION_POSITIONS, CAPTION_STYLES, FONTS, LOGO_POSITIONS, LOGO_SIZES, ids } from "./options";
import { storage } from "./storage";

const colour = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Colours must look like #FFD400.")
  .transform((c) => c.toUpperCase())
  .nullable();

export const brandSchema = z.object({
  font: z.enum(ids(FONTS)),
  captionStyle: z.enum(ids(CAPTION_STYLES)),
  captionPosition: z.enum(ids(CAPTION_POSITIONS)),
  textColor: colour,
  highlightColor: colour,
  logoPosition: z.enum(ids(LOGO_POSITIONS)),
  logoSize: z.enum(ids(LOGO_SIZES)),
  endCardText: z
    .string()
    .max(80, "Keep the end card under 80 characters.")
    .transform((t) => t.replace(/\s+/g, " ").trim()),
});

export type BrandValues = z.infer<typeof brandSchema>;

export const DEFAULT_BRAND: BrandValues = {
  font: "inter",
  captionStyle: "bold",
  captionPosition: "lower",
  textColor: null,
  highlightColor: null,
  logoPosition: "top-left",
  logoSize: "medium",
  endCardText: "",
};

export async function loadBrand(userId: string) {
  const row = await db.query.brandKits.findFirst({ where: eq(brandKits.userId, userId) });
  const values: BrandValues = row
    ? {
        font: row.font as BrandValues["font"],
        captionStyle: row.captionStyle as BrandValues["captionStyle"],
        captionPosition: row.captionPosition,
        textColor: row.textColor,
        highlightColor: row.highlightColor,
        logoPosition: row.logoPosition,
        logoSize: row.logoSize,
        endCardText: row.endCardText,
      }
    : DEFAULT_BRAND;
  const logoUrl = row?.logoKey ? await storage().readUrl(row.logoKey) : null;
  return { values, logoKey: row?.logoKey ?? null, logoUrl };
}

/** Logos are small images the worker overlays with ffmpeg: PNG (best, keeps transparency), JPEG or WebP. */
export function sniffImage(bytes: Uint8Array): { ext: string; type: string } | null {
  const b = bytes;
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", type: "image/png" };
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (
    b.length > 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  )
    return { ext: "webp", type: "image/webp" };
  return null;
}

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
