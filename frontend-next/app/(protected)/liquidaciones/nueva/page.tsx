"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Status } from "@/components/flows/Feedback";
import { Pager } from "@/components/flows/Pager";
import { paginate, registerQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { listarAgencias } from "@/lib/agencias";
import { decimal, decimalAmount, errorMessage, isoDate, matchesQuery, money, newestFirst, recordId, todayInLima, validDate } from "@/lib/flow-format";
import { listarGuias, obtenerGuia, puedeLiquidarGuia } from "@/lib/guias";
import { crearLiquidacion, obtenerGuiaParaLiquidar, type GuiaParaLiquidar, type DetalleGuiaParaLiquidar } from "@/lib/liquidaciones";

const loadChoices = () => Promise.all([listarGuias(), listarAgencias()]);

export default function NuevaLiquidacionPage() {
  const params = useSearchParams();
  const guideParam = params.get("guia") ?? params.get("guia_id");
  const guideId = recordId(guideParam);
  const { q, requestedPage } = registerQuery({ q: params.get("q") ?? undefined, page: params.get("page") ?? undefined });
  const router = useRouter();
  const [fields, setFields] = useState(() => ({ date: todayInLima(), notes: "", paid: "" }));
  const { data, loading, error } = useResource("liquidation-choices", loadChoices);
  const [guides, agencies] = data ?? [[], []];
  const names = new Map(agencies.map(({ id, nombre }) => [id, nombre]));
  const choices = guides.filter((guide) => puedeLiquidarGuia(guide.estado) &&
    matchesQuery(q, guide.numero_guia, names.get(guide.agencia_id))).sort(newestFirst);
  const { rows, page, hasNext } = paginate(choices, requestedPage);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("query") ?? "").trim();
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (guideId) next.set("guia", String(guideId));
    router.push(next.size ? `?${next}` : "/liquidaciones/nueva", { scroll: false });
  }

  function pick(id: number) {
    const next = new URLSearchParams(params);
    next.delete("guia_id");
    next.set("guia", String(id));
    return `?${next}`;
  }

  return (
    <>
      <h1 className="workspace-title">Nueva liquidación</h1>
      <section className="workspace-panel guide-form liquidation-picker">
        <h2 className="agency-form-heading">Guía a liquidar</h2>
        <form className="guide-product-filter" key={q} onSubmit={search}>
          <div className="agency-field">
            <label htmlFor="liquidation-form-query">Buscar guías</label>
            <input id="liquidation-form-query" name="query" type="text" autoComplete="off" maxLength={80} defaultValue={q} />
          </div>
          <button className="button button-secondary" type="submit">Buscar</button>
        </form>
        {loading ? null : <>
          <ul className="record-entries" aria-label="Guías a liquidar">
            {rows.map((guide) => <li key={guide.id} className="record-entry">
              <strong>{guide.numero_guia} — {isoDate(guide.fecha)}</strong>
              <span>{names.get(guide.agencia_id) ?? "—"}</span>
              <Link className="agency-open" href={pick(guide.id)} scroll={false}>Selecciona una guía</Link>
            </li>)}
          </ul>
          <Pager page={page} hasNext={hasNext} showPage endMessage="No hay más registros." />
        </>}
        {error && <Status error={error} />}
      </section>
      {guideId
        ? <SelectedGuide key={guideId} id={guideId} fields={fields} changeFields={setFields} />
        : <LiquidationDraft fields={fields} changeFields={setFields}
            loadError={guideParam ? "No se pudo cargar la guía seleccionada." :
              !loading && !choices.length && !error ? "No hay guías pendientes de liquidar." : undefined} />}
    </>
  );
}

type HeaderFields = { date: string; notes: string; paid: string };
type HeaderProps = { fields: HeaderFields; changeFields: (fields: HeaderFields) => void };

function SelectedGuide({ id, ...header }: HeaderProps & { id: number }) {
  const { data, loading, error } = useResource(id, async () => {
    const guide = await obtenerGuia(id);
    if (!puedeLiquidarGuia(guide.estado)) throw new Error("No se encontró la guía.");
    return obtenerGuiaParaLiquidar(id);
  }, "No se pudo cargar la guía seleccionada.");
  if (loading) return null;
  return <LiquidationDraft guide={data} loadError={error} {...header} />;
}

type Line = DetalleGuiaParaLiquidar & { returned: string; rate: string; unit: string };
const validRate = /^\d{1,3}(?:[.,]\d{1,2})?$/;
const sold = (line: Line) => Math.max(0, line.cantidad - Number(line.returned));

function Result({ label, children }: { label: string; children: ReactNode }) {
  return <div className="guide-line-result"><span>{label}</span><span>{children}</span></div>;
}

function LiquidationDraft({ guide, fields, changeFields, loadError }: HeaderProps & {
  guide?: GuiaParaLiquidar;
  loadError?: string;
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(() => (guide?.detalles ?? []).map((line) => ({
    ...line, returned: "0", rate: Number(line.porcentaje_cobro).toFixed(2), unit: Number(line.precio_a_liquidar).toFixed(2),
  })));
  const { date, notes, paid } = fields;
  const [linePage, setLinePage] = useState(1);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const { rows, page, hasNext } = paginate(lines, linePage, 30);

  function changeLine(id: number, changes: Partial<Line>) {
    setLines((current) => current.map((line) => line.detalle_guia_id === id ? { ...line, ...changes } : line));
  }

  function checkDraft() {
    if (!lines.length) return "Selecciona al menos un producto para liquidar.";
    if (lines.some((line) => (line.returned && !/^\d{1,8}$/.test(line.returned)) ||
        (line.rate && (!validRate.test(line.rate) || decimal(line.rate) > 100)) ||
        (line.unit && !decimalAmount.test(line.unit)))) {
      return "Revisa las devoluciones, el precio y el porcentaje de cada línea.";
    }
    if (lines.some((line) => Number(line.returned) > line.cantidad)) return "La cantidad devuelta no puede ser mayor a la cantidad entregada.";
    if (lines.some((line) => !decimalAmount.test(line.unit))) return "Introduce un precio a liquidar válido.";
    if (paid && !/^-?\d{1,8}(?:[.,]\d{1,2})?$/.test(paid)) return "Introduce un pago a cuenta válido.";
    if (!validDate(date)) return "Introduce una fecha válida.";
    if (notes.includes("\0")) return "Introduce una observación válida.";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!guide || pending) return;
    const invalid = checkDraft();
    if (invalid) { setError(invalid); return; }
    setError("");
    setPending(true);
    try {
      const saved = await crearLiquidacion({
        guia_id: guide.guia_id, fecha: date, observacion: notes || undefined,
        pago_a_cuenta: paid ? decimal(paid) : undefined,
        detalles: lines.map((line) => ({
          detalle_guia_id: line.detalle_guia_id, cantidad_devuelta: Number(line.returned),
          precio_a_liquidar: decimal(line.unit),
        })),
      });
      router.push(`/liquidaciones/${saved.id}`);
    } catch (error) {
      setError(errorMessage(error, "No se pudo crear la liquidación."));
      setPending(false);
    }
  }

  const total = lines.reduce((sum, line) => {
    const cents = sold(line) * Math.round(decimal(line.unit) * 100);
    return sum + (Number.isFinite(cents) ? cents : 0);
  }, 0) / 100;
  return (
    <form className="workspace-panel luxel-draft guide-form" noValidate onSubmit={submit}>
      <div className="detail-kicker"><strong>{guide ? `Guía ${guide.numero_guia}` : ""}</strong><p>{guide?.agencia}</p></div>
      <div className="guide-details-grid">
        <div className="agency-field">
          <label htmlFor="liquidation-form-date">Fecha</label>
          <input id="liquidation-form-date" name="date" type="date" autoComplete="off" value={date} required onChange={(event) => changeFields({ ...fields, date: event.target.value })} />
        </div>
        <div className="agency-field">
          <label htmlFor="liquidation-form-notes">Observación</label>
          <input id="liquidation-form-notes" name="notes" type="text" autoComplete="off" maxLength={500} value={notes} disabled={!guide}
            onChange={(event) => changeFields({ ...fields, notes: event.target.value })} />
        </div>
      </div>
      <div className="guide-lines">
        {rows.map((line) => {
          const id = line.detalle_guia_id;
          const quantity = sold(line);
          const percent = line.cantidad ? Math.round(quantity * 100 / line.cantidad) : 0;
          const subtotal = quantity * decimal(line.unit);
          return (
            <div className="guide-line-card flow-line-card" role="group" aria-label={line.producto} key={id}>
              <div className="guide-line-product"><span>Producto</span><strong>{line.producto}</strong></div>
              <Result label="Entregado">{line.cantidad}</Result>
              <div className="guide-line-field">
                <input aria-label="Devoluciones" inputMode="numeric" autoComplete="off" maxLength={8}
                  value={line.returned} onChange={(event) => changeLine(id, { returned: event.target.value })} />
              </div>
              <Result label="Vendido">{Number.isFinite(quantity) ? quantity : "—"}</Result>
              <Result label="% Venta">{Number.isFinite(percent) ? `${percent}%` : "—"}</Result>
              <Result label="Precio">{money(line.precio)}</Result>
              <div className="guide-line-field">
                <input aria-label="% Cobro agencia" inputMode="decimal" autoComplete="off" maxLength={6} value={line.rate}
                  onChange={(event) => {
                    const rate = event.target.value;
                    const price = Number(line.precio) * decimal(rate) / 100;
                    changeLine(id, { rate, unit: rate && Number.isFinite(price) ? price.toFixed(2) : "" });
                  }} />
              </div>
              <div className="guide-line-field">
                <input aria-label="Precio a liquidar" inputMode="decimal" autoComplete="off" maxLength={11} value={line.unit}
                  required onChange={(event) => changeLine(id, { unit: event.target.value })} />
              </div>
              <Result label="Subtotal">{line.unit && Number.isFinite(subtotal) ? money(subtotal) : "—"}</Result>
              <button className="guide-remove" type="button" onClick={() => setLines(lines.filter((item) => item.detalle_guia_id !== id))}>Quitar</button>
            </div>
          );
        })}
      </div>
      <p className="guide-hint">{guide && !lines.length && "Quitaste todos los productos. Agrega al menos uno para continuar."}</p>
      {(hasNext || page > 1) && <div className="agency-pager line-pager">
        <button className="button button-secondary" type="button" disabled={page === 1} onClick={() => setLinePage(page - 1)}>Página anterior</button>
        <p>{page} / {Math.ceil(lines.length / 30)}</p>
        <button className="button button-secondary" type="button" disabled={!hasNext} onClick={() => setLinePage(page + 1)}>Página siguiente</button>
      </div>}
      <div className="guide-total"><strong>Total a cobrar</strong><p>{money(total)}</p></div>
      <div className="agency-field">
        <label htmlFor="liquidation-form-paid">Pago a cuenta (opcional)</label>
        <input id="liquidation-form-paid" name="paid" inputMode="decimal" autoComplete="off" maxLength={11} placeholder="Dejar vacío si se cobra todo"
          value={paid} disabled={!guide} onChange={(event) => changeFields({ ...fields, paid: event.target.value })} />
      </div>
      <div className="detail-actions">
        <Link className="button button-secondary" href="/liquidaciones">Cancelar</Link>
        <div>{guide && <button className="button" type="submit" disabled={pending || !lines.length}>Crear liquidación</button>}</div>
      </div>
      <Status error={error || loadError} />
    </form>
  );
}
