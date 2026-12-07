"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Loading, ResourceError } from "@/components/flows/Feedback";
import { Fact, FlowRecord } from "@/components/flows/Record";
import { paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { obtenerAgencia } from "@/lib/agencias";
import { ESTADO_COBRANZA_LABEL, obtenerCobranzaPorLiquidacion } from "@/lib/cobranzas";
import { errorMessage, isoDate, money, recordId } from "@/lib/flow-format";
import { obtenerGuia } from "@/lib/guias";
import { ApiError } from "@/lib/http";
import { descargarLiquidacionPdf, ESTADO_LIQUIDACION_LABEL, imprimirLiquidacionPdf, obtenerLiquidacion } from "@/lib/liquidaciones";
import { cargarNombresProductos } from "@/lib/productos";

const columns = ["Producto", "Precio público", "Precio agencia", "Cantidad entregada", "Vendido", "Devoluciones", "% Venta", "Total"];

async function loadLiquidation(id: number) {
  if (!id) throw new Error("La liquidación no existe.");
  const liquidation = await obtenerLiquidacion(id);
  const [guide, collection] = await Promise.all([
    obtenerGuia(liquidation.guia_id),
    obtenerCobranzaPorLiquidacion(id).catch((error: unknown) => {
      if (error instanceof ApiError && (error.status === 404 || error.message === "La cobranza de la liquidación no existe.")) return null;
      throw error;
    }),
  ]);
  const guideLines = new Map(guide.detalles.map((item) => [item.id, item]));
  const productIds = liquidation.detalles.flatMap(({ detalle_guia_id }) => {
    const original = guideLines.get(detalle_guia_id ?? 0);
    return original ? [original.producto_id] : [];
  });
  const [agency, names] = await Promise.all([obtenerAgencia(guide.agencia_id), cargarNombresProductos(productIds)]);
  return { liquidation, guide, collection, agency, names, guideLines };
}

export default function LiquidacionDetallePage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { requestedPage } = useRegisterQuery();
  const { data, error, loading } = useResource(id, () => loadLiquidation(id));
  const [pdfError, setPdfError] = useState("");
  const [pdfPending, setPdfPending] = useState(false);
  if (loading) return <Loading />;
  if (!data) return <ResourceError title="Detalle del registro" back="/liquidaciones" error={error} />;

  const { liquidation, guide, collection, agency, names, guideLines } = data;
  const { rows, total, page, hasNext } = paginate(liquidation.detalles.toSorted((a, b) => a.id - b.id), requestedPage);
  const pending = Number(collection?.monto_pendiente) > 0;

  async function pdf(print: boolean) {
    if (pdfPending) return;
    setPdfPending(true);
    setPdfError("");
    try {
      if (print) await imprimirLiquidacionPdf(id);
      else await descargarLiquidacionPdf(id);
    } catch (error) {
      setPdfError(errorMessage(error, "No se pudo generar el PDF."));
    } finally {
      setPdfPending(false);
    }
  }

  return <FlowRecord title={`Liquidación #${id}`} kind="Liquidación" code={guide.numero_guia} back="/liquidaciones"
    date={isoDate(liquidation.fecha)} status={ESTADO_LIQUIDACION_LABEL[liquidation.estado]} notes={liquidation.observacion}
    agency={agency.nombre} page={page} total={total} hasNext={hasNext} error={pdfError}
    actions={<>
      <div></div><div></div><div></div><div></div>
      <div>{liquidation.estado === "LIQUIDADO" && <Link className="button button-danger" href={`/liquidaciones/${id}/anular`}>Anular</Link>}</div>
      <div><button className="button button-secondary" type="button" disabled={pdfPending} onClick={() => pdf(false)}>Descargar PDF</button></div>
      <div><button className="button button-secondary" type="button" disabled={pdfPending} onClick={() => pdf(true)}>Imprimir</button></div>
    </>}
    summary={collection && <div className="detail-panel" role="region" aria-label="Cobranza">
      <div className="detail-kicker"><h2>Cobranza</h2><strong>{money(collection.monto)}</strong></div>
      <div className="detail-facts">
        <Fact label="Monto total">{pending ? "A cuenta" : "Pagado"}</Fact>
        <Fact label={money(collection.monto_pagado)}>{pending ? "Saldo pendiente" : "Pendiente"}</Fact>
        <Fact label={money(collection.monto_pendiente)}>{ESTADO_COBRANZA_LABEL[collection.estado]}</Fact>
      </div>
    </div>}
    related={<>
      <Link className="button button-secondary" href={`/guias/${guide.id}`}>Ver guía {guide.numero_guia}</Link>
      {collection && <Link className="button button-secondary" href={`/cobranzas?cobranza=${collection.id}`}>Gestionar en Cobranzas</Link>}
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
    </div>} />;
}
