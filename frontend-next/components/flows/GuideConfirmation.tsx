import { useParams } from "next/navigation";
import { Loading, ResourceError } from "./Feedback";
import { ConfirmRecord } from "./Record";
import { useResource } from "./use-resource";
import { recordId } from "@/lib/flow-format";
import { anularGuia, ESTADO_GUIA_LABEL, obtenerGuia, puedeAnularGuia, reactivarGuia } from "@/lib/guias";

export function GuideConfirmation({ reactivating = false }: { reactivating?: boolean }) {
  const id = recordId(useParams<{ id: string }>().id);
  const { data: guide, loading, error } = useResource(id, () => obtenerGuia(id));
  if (loading) return <Loading />;
  const back = id ? `/guias/${id}` : "/guias";
  const label = reactivating ? "Reactivar guía" : "Anular guía";
  if (!guide) return <ResourceError title={label} back={back} error={error ?? "La guía no existe."} />;
  if (reactivating ? guide.estado !== "ANULADA" : !puedeAnularGuia(guide.estado)) {
    const message = reactivating ? "Solo se puede reactivar una guía anulada." :
      guide.estado === "ANULADA" ? "La guía ya está anulada." : "No se puede eliminar una guía que este liquidada.";
    return <ResourceError title={label} back={back} error={message} />;
  }
  const description = reactivating
    ? "Vuelve a estado 'En venta' y lo que había regresado al stock sale de nuevo."
    : "Lo entregado en esta guía regresa al stock del almacén. Puedes reactivarla después si fue un error.";
  return <ConfirmRecord key={id} title={`¿${reactivating ? "Reactivar" : "Anular"} la guía ${guide.numero_guia}?`}
    description={description} status={ESTADO_GUIA_LABEL[guide.estado]} label={label} back={back} danger={!reactivating}
    save={() => reactivating ? reactivarGuia(id) : anularGuia(id)}
    fallback={reactivating ? "No se pudo reactivar la guía." : "No se pudo anular la guía."} />;
}
