import Link from "next/link";
import { ResourceError, Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { readResource, serverGet } from "@/lib/server-api";
import { money, recordId } from "@/lib/flow-format";
import { obtenerProducto } from "@/lib/productos";

export default async function ProductoDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const id = recordId((await params).id);
  const { data, error } = await readResource(() => obtenerProducto(id, serverGet));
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
