import type { Metadata } from "next";
import "./globals.css";
import "./typography.css";

export const metadata: Metadata = {
  title: "CareLink | Hospital Portal",
  description: "Connected maternal care. Hospital patient registration and records.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
