import "@fontsource-variable/instrument-sans/index.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Sourcebook", template: "%s | Sourcebook" },
  description: "Ask questions about your own documents.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#000000" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh font-sans text-base leading-relaxed antialiased">{children}</body>
    </html>
  );
}
