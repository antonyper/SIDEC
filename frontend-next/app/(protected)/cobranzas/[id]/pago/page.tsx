import { CollectionRecord } from "@/components/flows/CollectionRecord";
import PaymentForm from "./PaymentForm";

export default async function CobranzaPagoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CollectionRecord id={id} title="Registrar pago">
      {(collection) => <PaymentForm key={collection.id} collection={collection} />}
    </CollectionRecord>
  );
}
