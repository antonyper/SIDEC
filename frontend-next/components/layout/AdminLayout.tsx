import { redirect } from "next/navigation";
import { verifySession } from "@/lib/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { rol } = await verifySession();
  if (rol !== "ADMIN") redirect("/");
  return children;
}
