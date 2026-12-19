import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// San Francisco on Apple devices (system font stack in globals.css); Inter everywhere else.
// latin-ext covers Yoruba, Igbo and Hausa letters.
const inter = Inter({ variable: "--font-body", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: { default: "SavieClip: long videos into short clips", template: "%s · SavieClip" },
  description:
    "Turn sermons, podcasts and livestreams into captioned short clips. Every pick comes with a reason, and you only pay for what you export.",
};

export const viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f5f7" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }] };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
