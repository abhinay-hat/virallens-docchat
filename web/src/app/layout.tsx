import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "docchat",
  description: "Ask questions about your own documents and see where every answer came from.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink-900 antialiased">{children}</body>
    </html>
  );
}
