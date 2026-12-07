"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Loading, ResourceError } from "@/components/flows/Feedback";
import { FlowRecord } from "@/components/flows/Record";
import { paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { obtenerAgencia } from "@/lib/agencias";
import { errorMessage, isoDate, recordId } from "@/lib/flow-format";
import { descargarGuiaPdf, ESTADO_GUIA_LABEL, imprimirGuiaPdf, obtenerGuia, puedeAnularGuia, puedeLiquidarGuia } from "@/lib/guias";
import { cargarNombresProductos } from "@/lib/productos";

async function loadGuide(id: number) {
  if (!id) throw new Error("La guía no existe.");
  const guide = await obtenerGuia(id);
  const [agency, names] = await Promise.all([
    obtenerAgencia(guide.agencia_id),
    cargarNombresProductos(guide.detalles.map((line) => line.producto_id)),
  ]);
  return { guide, agency, names };
}

const fixed = (value: number | string) => Number(value).toFixed(2);
const hundredths = (value: number | string) => BigInt(Math.round(Number(value) * 100));

// The guide readout uses decimal ties rounded to even.
function lineMoney(numerator: bigint, divisor: bigint) {
  const negative = numerator < BigInt(0);
  const absolute = negative ? -numerator : numerator;
  const two = BigInt(2);
  let cents = absolute / divisor;
  const twiceRemainder = two * (absolute % divisor);
  if (twiceRemainder > divisor || (twiceRemainder === divisor && cents % two !== BigInt(0))) cents++;
  const digits = cents.toString().padStart(3, "0");
  return `S/ ${negative ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export default function GuiaDetallePage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { requestedPage } = useRegisterQuery();
  const { data, error, loading } = useResource(id, () => loadGuide(id));
  const [pdfError, setPdfError] = useState("");
  const [pdfPending, setPdfPending] = useState(false);
  if (loading) return <Loading />;
  if (!data) return <ResourceError title="Detalle del registro" back="/guias" error={error} />;

  const { guide, agency, names } = data;
  const back = `/guias/${id}`;
  const { rows, total, page, hasNext } = paginate(guide.detalles.toSorted((a, b) => a.id - b.id), requestedPage);

  async function pdf(print: boolean) {
    if (pdfPending) return;
    setPdfPending(true);
    setPdfError("");
    try {
      if (print) await imprimirGuiaPdf(id);
      else await descargarGuiaPdf(id, guide.numero_guia);
    } catch (error) {
      setPdfError(errorMessage(error, "No se pudo generar el PDF."));
    } finally {
      setPdfPending(false);
    }
  }

  return <FlowRecord title={`Guía ${guide.numero_guia}`} kind="Guía" code={guide.numero_guia} back="/guias"
    date={isoDate(guide.fecha)} status={ESTADO_GUIA_LABEL[guide.estado]} notes={guide.observacion} agency={agency.nombre}
    page={page} total={total} hasNext={hasNext} error={pdfError}
    actions={<>
      <div>{guide.estado !== "ANULADA" && <Link className="button button-secondary" href={`${back}/editar`}>Editar</Link>}</div>
      <div>{puedeLiquidarGuia(guide.estado) && <Link className="button" href={`/liquidaciones/nueva?guia=${id}`}>Liquidar</Link>}</div>
      <div>{puedeAnularGuia(guide.estado) && <Link className="button button-danger" href={`${back}/anular`}>Anular</Link>}</div>
      <div>{guide.estado === "ANULADA" && <Link className="button button-secondary" href={`${back}/reactivar`}>Reactivar</Link>}</div>
      <div></div>
      <div><button className="button button-secondary" type="button" disabled={pdfPending} onClick={() => pdf(false)}>Descargar PDF</button></div>
      <div><button className="button button-secondary" type="button" disabled={pdfPending} onClick={() => pdf(true)}>Imprimir</button></div>
    </>}
    entries={rows.map(({ id, producto_id, cantidad, precio, porcentaje_cobro, liquidaciones_activas }) => {
      const unit = precio == null || porcentaje_cobro == null ? "—" : lineMoney(hundredths(precio) * hundredths(porcentaje_cobro), BigInt(10_000));
      const value = precio == null ? "—" : lineMoney(hundredths(cantidad) * hundredths(precio), BigInt(100));
      return (
        <li className="record-entry" key={id}>
          <strong>{names.get(producto_id) ?? `Producto #${producto_id}`}</strong>
          <span>{fixed(cantidad)} entregados · {precio == null ? "—" : `S/ ${fixed(precio)}`} · {porcentaje_cobro == null ? "—" : `${fixed(porcentaje_cobro)}%`} cobro · {unit} precio agencia · {value} valor</span>
          {liquidaciones_activas.map((item) => <Link key={item.liquidacion_id} className="agency-open" href={`/liquidaciones/${item.liquidacion_id}`}>
            Liquidación #{item.liquidacion_id}
          </Link>)}
        </li>
      );
    })} />;
}
