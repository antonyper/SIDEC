import AppShell from "@/components/layout/AppShell";
import { verifySession } from "@/lib/session";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const usuario = await verifySession();
  return <AppShell usuario={usuario}>{children}</AppShell>;
}
