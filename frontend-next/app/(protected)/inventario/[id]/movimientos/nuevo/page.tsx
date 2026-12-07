import { MovementForm } from "@/components/flows/MovementForm";
import { verifySession } from "@/lib/session";

export default async function NuevoMovimientoPage() {
  const { rol } = await verifySession();
  return <MovementForm role={rol} />;
}
