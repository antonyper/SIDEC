import { MovementForm } from "@/components/flows/MovementForm";
import { verifySession } from "@/lib/session";

export default async function EditarMovimientoPage() {
  const { rol } = await verifySession();
  return <MovementForm role={rol} editing />;
}
