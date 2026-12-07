import { useParams } from "next/navigation";
import { darDeBajaProducto, eliminarProducto, reactivarProducto, obtenerProducto } from "@/lib/productos";
import { recordId } from "@/lib/flow-format";
import { Loading, ResourceError } from "./Feedback";
import { ConfirmRecord } from "./Record";
import { useResource } from "./use-resource";

export function ProductConfirmation({ deleting = false }: { deleting?: boolean }) {
  const id = recordId(useParams<{ id: string }>().id);
  const { data, loading, error } = useResource(id, () => obtenerProducto(id));
  if (loading) return <Loading />;
  const back = id ? `/productos/${id}` : "/productos";
  if (!data) return <ResourceError title="Confirmar cambio de producto" back={back} error={error} />;
  const active = data.estado === "ACTIVO";
  const title = `${deleting ? "Eliminar" : active ? "Desactivar" : "Reactivar"} producto`;
  const save = deleting ? eliminarProducto : active ? darDeBajaProducto : reactivarProducto;
  return <ConfirmRecord key={id} title={title} description={`Revisa este cambio para ${data.nombre} antes de continuar.`}
    status={active ? "Activo" : "Inactivo"} label="Confirmar cambio" back={back} destination={deleting ? "/productos" : back}
    danger={deleting || active} save={() => save(id)} fallback="No se pudo guardar el producto." />;
}
