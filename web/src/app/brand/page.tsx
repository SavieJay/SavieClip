import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { BrandForm } from "@/components/brand-form";
import { PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { loadBrand } from "@/lib/brand";
import { BRAND_FONT_FAMILIES } from "@/lib/brand-fonts";
import { creditBalance } from "@/lib/credits";

export const metadata: Metadata = { title: "Brand kit" };

export default async function BrandPage() {
  const user = await requireUser();
  const [brand, balance] = await Promise.all([loadBrand(user.id), creditBalance(user.id)]);
  return (
    <>
      <AppHeader minutesLeft={Math.floor(balance / 60)} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
        <PageHeader
          title="Brand kit"
          intro="Set your look once and every clip uses it: caption font and colours, your logo, and an end card that tells viewers where to find you. Saving updates the previews of your recent clips."
        />
        <BrandForm initial={brand.values} initialLogoUrl={brand.logoUrl} fontFamilies={BRAND_FONT_FAMILIES} />
      </main>
    </>
  );
}
