import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth/AuthContext";
import AppShell from "@/components/layout/AppShell";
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
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
