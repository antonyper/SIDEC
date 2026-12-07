import Link from "next/link";
import { ResourceError } from "@/components/flows/Feedback";
import { Fact, FlowRecord } from "@/components/flows/Record";
import { paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { RecordPdf, RecordPdfButton, RecordPdfStatus } from "@/components/flows/RecordPdf";
import { readResource, serverGet } from "@/lib/server-api";
import { obtenerAgencia } from "@/lib/agencias";
import { ESTADO_COBRANZA_LABEL, obtenerCobranzaPorLiquidacion } from "@/lib/cobranzas";
import { isoDate, money, recordId } from "@/lib/flow-format";
import { obtenerGuia } from "@/lib/guias";
import { ApiError } from "@/lib/http";
import { ESTADO_LIQUIDACION_LABEL, obtenerLiquidacion } from "@/lib/liquidaciones";
import { cargarNombresProductos } from "@/lib/productos";

const columns = ["Producto", "Precio público", "Precio agencia", "Cantidad entregada", "Vendido", "Devoluciones", "% Venta", "Total"];

async function loadLiquidation(id: number) {
  if (!id) throw new Error("La liquidación no existe.");
  const liquidation = await obtenerLiquidacion(id, serverGet);
  const [guide, collection] = await Promise.all([
    obtenerGuia(liquidation.guia_id, serverGet),
    obtenerCobranzaPorLiquidacion(id, serverGet).catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 404 || error.message === "La cobranza de la liquidación no existe.")) return null;
      throw error;
    }),
  ]);
  const guideLines = new Map(guide.detalles.map((item) => [item.id, item]));
  const productIds = liquidation.detalles.flatMap(({ detalle_guia_id }) => {
    const original = guideLines.get(detalle_guia_id ?? 0);
    return original ? [original.producto_id] : [];
  });
  const [agency, names] = await Promise.all([obtenerAgencia(guide.agencia_id, serverGet), cargarNombresProductos(productIds, serverGet)]);
  return { liquidation, guide, collection, agency, names, guideLines };
}

export default async function LiquidacionDetallePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RegisterSearchParams>;
}) {
  const id = recordId((await params).id);
  const { requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => loadLiquidation(id));
  if (!data) return <ResourceError title="Detalle del registro" back="/liquidaciones" error={error} />;

  const { liquidation, guide, collection, agency, names, guideLines } = data;
  const { rows, total, page, hasNext } = paginate(liquidation.detalles.toSorted((a, b) => a.id - b.id), requestedPage);
  const pending = Number(collection?.monto_pendiente) > 0;

  return (
    <RecordPdf id={id}>
      <FlowRecord title={`Liquidación #${id}`} kind="Liquidación" code={guide.numero_guia} back="/liquidaciones"
        date={isoDate(liquidation.fecha)} status={ESTADO_LIQUIDACION_LABEL[liquidation.estado]} notes={liquidation.observacion}
        agency={agency.nombre} page={page} total={total} hasNext={hasNext} feedback={<RecordPdfStatus />}
        actions={<>
          <div></div><div></div><div></div><div></div>
          <div>{liquidation.estado === "LIQUIDADO" && <Link className="button button-danger" href={`/liquidaciones/${id}/anular`}>Anular</Link>}</div>
          <div><RecordPdfButton /></div>
        </>}
        summary={collection && <div className="detail-panel" role="region" aria-label="Cobranza">
          <div className="detail-kicker"><h2>Cobranza</h2><strong>{ESTADO_COBRANZA_LABEL[collection.estado]}</strong></div>
          <div className="detail-facts">
            <Fact label="Monto total">{money(collection.monto)}</Fact>
            <Fact label={pending ? "A cuenta" : "Pagado"}>{money(collection.monto_pagado)}</Fact>
            <Fact label={pending ? "Saldo pendiente" : "Pendiente"}>{money(collection.monto_pendiente)}</Fact>
          </div>
        </div>}
        related={<>
          <Link className="button button-secondary" href={`/guias/${guide.id}`}>Ver guía {guide.numero_guia}</Link>
          {collection && <Link className="button button-secondary" href={`/cobranzas/${collection.id}`}>Gestionar en Cobranzas</Link>}
        </>}
        table={<div className="flow-table-wrap liquidation-detail-table">
          <table className="agency-table flow-table">
            <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
            <tbody>{rows.map((line) => {
              const original = guideLines.get(line.detalle_guia_id ?? 0);
              const price = original?.precio;
              const delivered = Number(line.cantidad_vendida) + Number(line.cantidad_devuelta);
              const percent = delivered ? `${(Number(line.cantidad_vendida) / delivered * 100).toFixed(0)}%` : "—";
              const rate = original?.porcentaje_cobro;
              const unit = price == null || rate == null ? null : (Number(price) * Number(rate) / 100).toFixed(2);
              return <tr key={line.id}>
                <td>{(original && names.get(original.producto_id)) ?? "Producto eliminado"}</td>
                <td>{price == null ? "—" : money(price)}</td><td>{unit == null ? "—" : money(unit)}</td>
                <td>{delivered}</td><td>{line.cantidad_vendida}</td><td>{line.cantidad_devuelta}</td>
                <td>{percent}</td><td>{money(line.total)}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>} />
    </RecordPdf>
  );
}
