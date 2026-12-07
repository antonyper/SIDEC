"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import { Loading, ResourceError, Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { Pager, RegisterMeta, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { isoDate, newestFirst, recordId } from "@/lib/flow-format";
import { esMovimientoManualEditable, listarMovimientosPorProducto, type TipoMovimientoInventario } from "@/lib/inventario";
import { obtenerProducto } from "@/lib/productos";

const movementLabels: Record<TipoMovimientoInventario, string> = {
  STOCK_INICIAL: "Stock inicial", INGRESO: "Ingreso", SALIDA_GUIA: "Salida guía", DEVOLUCION: "Devolución",
};

export default function KardexPage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { usuario } = useAuth();
  const { requestedPage } = useRegisterQuery();
  const { data, loading, error } = useResource(id, () => {
    if (!id) return Promise.reject(new Error("Producto no disponible."));
    return Promise.all([obtenerProducto(id), listarMovimientosPorProducto(id)]);
  });
  if (loading) return <Loading />;
  if (!data) return <ResourceError title="Detalle del registro" back="/inventario" error={error} />;

  const [product, movements] = data;
  const sorted = movements.toSorted(newestFirst);
  const { rows, page, hasNext, total } = paginate(sorted, requestedPage);
  const path = `/inventario/${id}/movimientos`;
  const admin = usuario?.rol === "ADMIN";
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
