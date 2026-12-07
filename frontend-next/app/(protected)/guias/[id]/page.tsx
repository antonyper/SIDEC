import Link from "next/link";
import { ResourceError } from "@/components/flows/Feedback";
import { FlowRecord } from "@/components/flows/Record";
import { paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { RecordPdf, RecordPdfButton, RecordPdfStatus } from "@/components/flows/RecordPdf";
import { readResource, serverGet } from "@/lib/server-api";
import { obtenerAgencia } from "@/lib/agencias";
import { isoDate, recordId } from "@/lib/flow-format";
import { ESTADO_GUIA_LABEL, obtenerGuia, puedeAnularGuia, puedeLiquidarGuia } from "@/lib/guias";
import { cargarNombresProductos } from "@/lib/productos";

async function loadGuide(id: number) {
  if (!id) throw new Error("La guía no existe.");
  const guide = await obtenerGuia(id, serverGet);
  const [agency, names] = await Promise.all([
    obtenerAgencia(guide.agencia_id, serverGet),
    cargarNombresProductos(guide.detalles.map((line) => line.producto_id), serverGet),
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

export default async function GuiaDetallePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RegisterSearchParams>;
}) {
  const id = recordId((await params).id);
  const { requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => loadGuide(id));
  if (!data) return <ResourceError title="Detalle del registro" back="/guias" error={error} />;

  const { guide, agency, names } = data;
  const back = `/guias/${id}`;
  const { rows, total, page, hasNext } = paginate(guide.detalles.toSorted((a, b) => a.id - b.id), requestedPage);

  return (
    <RecordPdf id={id} guideNumber={guide.numero_guia}>
      <FlowRecord title={`Guía ${guide.numero_guia}`} kind="Guía" code={guide.numero_guia} back="/guias"
        date={isoDate(guide.fecha)} status={ESTADO_GUIA_LABEL[guide.estado]} notes={guide.observacion} agency={agency.nombre}
        page={page} total={total} hasNext={hasNext} feedback={<RecordPdfStatus />}
        actions={<>
          <div>{guide.estado !== "ANULADA" && <Link className="button button-secondary" href={`${back}/editar`}>Editar</Link>}</div>
          <div>{puedeLiquidarGuia(guide.estado) && <Link className="button" href={`/liquidaciones/nueva?guia=${id}`}>Liquidar</Link>}</div>
          <div>{puedeAnularGuia(guide.estado) && <Link className="button button-danger" href={`${back}/anular`}>Anular</Link>}</div>
          <div>{guide.estado === "ANULADA" && <Link className="button button-secondary" href={`${back}/reactivar`}>Reactivar</Link>}</div>
          <div></div>
          <div><RecordPdfButton /></div>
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
        })} />
    </RecordPdf>
  );
}
