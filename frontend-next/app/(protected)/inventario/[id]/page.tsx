import Link from "next/link";
import { verifySession } from "@/lib/session";
import { ResourceError, Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { Pager } from "@/components/flows/Pager";
import { RegisterMeta, paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { readResource, serverGet } from "@/lib/server-api";
import { isoDate, newestFirst, recordId } from "@/lib/flow-format";
import { esMovimientoManualEditable, listarMovimientosPorProducto, type TipoMovimientoInventario } from "@/lib/inventario";
import { obtenerProducto } from "@/lib/productos";

const movementLabels: Record<TipoMovimientoInventario, string> = {
  STOCK_INICIAL: "Stock inicial", INGRESO: "Ingreso", SALIDA_GUIA: "Salida guía", DEVOLUCION: "Devolución",
};

export default async function KardexPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RegisterSearchParams>;
}) {
  const id = recordId((await params).id);
  const { rol } = await verifySession();
  const { requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => {
    if (!id) throw new Error("Producto no disponible.");
    return Promise.all([obtenerProducto(id, serverGet), listarMovimientosPorProducto(id, serverGet)]);
  });
  if (!data) return <ResourceError title="Detalle del registro" back="/inventario" error={error} />;

  const [product, movements] = data;
  const sorted = movements.toSorted(newestFirst);
  const { rows, page, hasNext, total } = paginate(sorted, requestedPage);
  const path = `/inventario/${id}/movimientos`;
  const admin = rol === "ADMIN";
  const editable = admin ? rows.filter(esMovimientoManualEditable) : [];

  return (
    <>
      <Link className="button button-secondary record-back" href="/inventario">Volver a la lista</Link>
      <h1 className="workspace-title">{product.nombre}</h1>
      <div className="detail-kicker"><p>Inventario</p><p>{product.codigo}</p></div>
      <section className="detail-panel">
        <div className="detail-facts">
          <Fact label="Último movimiento">{isoDate(sorted[0]?.fecha)}</Fact>
          <Fact label="Estado">{product.estado === "ACTIVO" ? "Activo" : "Inactivo"}</Fact>
          <Fact label="Categoría" wide>{product.categoria || "—"}</Fact>
        </div>
        <div></div>
      </section>
      <section className="detail-related">
        <h2>Líneas del registro</h2>
        <div>{admin && <Link className="button" href={`${path}/nuevo`}>Registrar movimiento manual</Link>}</div>
        <RegisterMeta label="Líneas del registro" total={total} page={page} />
        <ul className="record-entries" aria-label="Entradas del registro">
          {rows.map((item) => (
            <li className="record-entry" key={item.id}>
              <strong>{movementLabels[item.tipo]}</strong>
              <span>{[isoDate(item.fecha), `${Number(item.cantidad).toFixed(2)} unidades`, item.observacion].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ul>
        <ul className="record-entries" aria-label="Movimientos de inventario editables">
          {editable.map((item) => (
            <li className="record-entry" key={item.id}>
              <span>{item.tipo} · {isoDate(item.fecha)} · {Number(item.cantidad).toFixed(2)}</span>
              <Link className="agency-open" href={`${path}/${item.id}/editar`}>Editar</Link>
            </li>
          ))}
        </ul>
        <Pager page={page} hasNext={hasNext} endMessage="No hay más entradas." />
      </section>
      <Status />
    </>
  );
}
