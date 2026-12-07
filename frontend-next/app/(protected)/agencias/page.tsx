import { verifySession } from "@/lib/session";
import AgenciasClient from "./AgenciasClient";

export default async function AgenciasPage() {
  const { rol } = await verifySession();
  return <AgenciasClient role={rol} />;
}
