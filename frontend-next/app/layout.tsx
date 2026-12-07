import type { Metadata } from "next";
import "./globals.css";
import "./legacy.css";

export const metadata: Metadata = {
  title: "SIDEC — validación",
  description: "Sistema de distribución y consignación",
  applicationName: "SIDEC",
  appleWebApp: { capable: true, title: "SIDEC" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es-PE">
      <body>{children}</body>
    </html>
  );
}
