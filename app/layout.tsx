import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JEE Arena",
  description: "Create and take JEE Main practice tests.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head><link rel="icon" type="image/svg+xml" href="/favicon.svg" /></head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
