"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Loading, ResourceError, Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { useResource } from "@/components/flows/use-resource";
import { money, recordId } from "@/lib/flow-format";
import { obtenerProducto } from "@/lib/productos";

export default function ProductoDetallePage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { data, loading, error } = useResource(id, () => obtenerProducto(id));
  if (loading) return <Loading />;
  if (!data) return <ResourceError title="Producto" back="/productos" error={error} />;
  const back = `/productos/${id}`;
  return (
    <>
      <h1 className="workspace-title">{data.nombre}</h1>
      <div className="detail-kicker"><p>Producto</p><p>{data.codigo}</p></div>
      <section className="detail-panel">
        <div className="detail-facts">
          <Fact label="Categoría">{data.categoria || "—"}</Fact>
          <div className="detail-fact"><span>Precio</span><output>{data.precio == null ? "—" : money(data.precio)}</output></div>
          <Fact label="Estado">{data.estado === "ACTIVO" ? "Activo" : "Inactivo"}</Fact>
        </div>
        <div className="detail-actions">
          <Link className="button" href={`${back}/editar`}>Editar producto</Link>
          <Link className="button button-secondary" href={`${back}/estado`}>Cambiar estado</Link>
          <Link className="button button-danger" href={`${back}/eliminar`}>Eliminar producto</Link>
        </div>
        <Status />
      </section>
    </>
  );
}
