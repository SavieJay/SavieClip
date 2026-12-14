import type { Metadata } from "next";
import { Outfit, Rubik } from "next/font/google";
import "./globals.css";

// Outfit for headings, Rubik for text. latin-ext covers Yoruba, Igbo and Hausa letters.
const heading = Outfit({ variable: "--font-heading", subsets: ["latin", "latin-ext"], weight: ["600", "700", "800"] });
const body = Rubik({ variable: "--font-body", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });

export const metadata: Metadata = {
  title: { default: "SavieClip: long videos into short clips", template: "%s · SavieClip" },
  description:
    "Turn sermons, podcasts and livestreams into captioned short clips. Every pick comes with a reason, and you only pay for what you export.",
};

export const viewport = { themeColor: "#f5f5f4" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
