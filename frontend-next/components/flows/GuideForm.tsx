import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Loading, ResourceError, Status } from "./Feedback";
import { useResource } from "./use-resource";
import { listarAgencias, type AgenciaListItem } from "@/lib/agencias";
import { decimal, decimalAmount, errorMessage, isoDate, matchesQuery, todayInLima, validDate } from "@/lib/flow-format";
import {
  actualizarGuia, crearGuia, ESTADO_GUIA_LABEL, listarGuias, obtenerGuia, obtenerSiguienteNumeroGuia,
  type DetalleGuia, type EstadoGuia, type Guia,
} from "@/lib/guias";
import { listarProductos, type ProductoListItem } from "@/lib/productos";

const editableStates = ["EN_VENTA", "PENDIENTE_LIQUIDACION", "PARCIALMENTE_LIQUIDADA", "LIQUIDADA"] as const;
const baseRates = ["0", "20", "50", "100"];
const maxLines = 30;
const ratePattern = /^\d{1,3}(?:[.,]\d{1,2})?$/;

type DraftLine = {
  key: number;
  product: string;
  quantity: string;
  price: string;
  rate: string;
  original?: DetalleGuia;
};

function blankLine(key: number, rate = "20"): DraftLine {
  return { key, product: "", quantity: "1", price: "", rate };
}

const byName = (a: { nombre: string; id: number }, b: { nombre: string; id: number }) =>
  a.nombre.localeCompare(b.nombre, "es-PE") || a.id - b.id;

async function loadGuideForm(id?: number) {
  const filters = id ? {} : { estado: "ACTIVO" as const };
  const [agencies, products, guide, suggestion] = await Promise.all([
    listarAgencias(filters),
    listarProductos(filters),
    id ? obtenerGuia(id) : undefined,
    id ? undefined : obtenerSiguienteNumeroGuia(),
  ]);
  if (agencies.length > 512) throw new Error("Hay demasiadas agencias para este formulario.");
  return { agencies: agencies.sort(byName), products: products.sort(byName), guide, suggestion: suggestion?.numero_guia };
}

export function GuideForm({ id }: { id?: number }) {
  const back = id ? `/guias/${id}` : "/guias";
  const { data, loading, error } = useResource(id ?? "new-guide", () => loadGuideForm(id));
  if (loading) return <Loading />;
  if (!data || data.guide?.estado === "ANULADA") {
    return <ResourceError title={id ? "Editar guía" : "Crear una guía"} back={back} error={error ??
      "El estado 'Anulada' no se cambia editando la guía: usa el botón Anular o Reactivar."} />;
  }
  return <GuideDraft key={id ?? "new"} {...data} back={back} />;
}

function GuideDraft({ agencies, products, guide, suggestion, back }: {
  agencies: AgenciaListItem[];
  products: ProductoListItem[];
  guide?: Guia;
  suggestion?: string;
  back: string;
}) {
  const router = useRouter();
  const editing = Boolean(guide);
  const prefix = editing ? "guide-edit" : "guide-form";
  const [number, setNumber] = useState(guide?.numero_guia ?? suggestion ?? "");
  const [date, setDate] = useState(guide ? isoDate(guide.fecha) : todayInLima);
  const [agency, setAgency] = useState(guide ? String(guide.agencia_id) : "");
  const [status, setStatus] = useState<EstadoGuia>(guide?.estado ?? "EN_VENTA");
  const [notes, setNotes] = useState(guide?.observacion ?? "");
  const [rate, setRate] = useState("20");
  const [rates, setRates] = useState(baseRates);
  const [preferredIds, setPreferredIds] = useState<number[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [updatingRates, setUpdatingRates] = useState(false);
  const [linePage, setLinePage] = useState(0);
  const nextKey = useRef(-1);
  const [lines, setLines] = useState<DraftLine[]>(() => guide
    ? guide.detalles.toSorted((a, b) => a.id - b.id).map((original) => ({
      key: original.id, product: String(original.producto_id), quantity: String(original.cantidad),
      price: original.precio == null ? "" : Number(original.precio).toFixed(2),
      rate: original.porcentaje_cobro == null ? "" : Number(original.porcentaje_cobro).toFixed(2),
      original,
    }))
    : [blankLine(0)]);
  const productById = new Map(products.map((product) => [String(product.id), product]));
  const matching = products.filter((product) => {
    const normalize = (value: string) => editing ? value : value.normalize("NFD").replace(/\p{Diacritic}/gu, "");
    return matchesQuery(normalize(filter), normalize(product.nombre), product.codigo);
  });
  const preferred = new Set(preferredIds);
  const choices = matching.toSorted((a, b) => Number(preferred.has(b.id)) - Number(preferred.has(a.id))).slice(0, 120);
  const selection = new Set(lines.map((line) => line.product));
  const options = [...choices, ...products.filter((product) => selection.has(String(product.id)) && !choices.includes(product))];
  const lastPage = Math.max(0, Math.ceil(lines.length / maxLines) - 1);
  const page = Math.min(linePage, lastPage);
  const visibleLines = editing ? lines.slice(page * maxLines, (page + 1) * maxLines) : lines;
  const catalogNote = !choices.length
    ? (filter ? "No hay productos que coincidan. Usa Mostrar todos los productos para borrar el filtro." : "No hay productos activos disponibles.")
    : matching.length >= 120 ? "Se muestran los primeros 120 productos activos. Refina la búsqueda para encontrar otro producto."
      : filter ? `${matching.length} ${matching.length === 1 ? "producto encontrado" : "productos encontrados"}.`
        : `${matching.length} ${matching.length === 1 ? "producto activo disponible" : "productos activos disponibles"}.`;

  function updateLine(key: number, changes: Partial<DraftLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...changes } : line));
  }

  function selectProduct(line: DraftLine, product: string) {
    const price = productById.get(product)?.precio;
    updateLine(line.key, { product, price: price == null ? "" : Number(price).toFixed(2) });
  }

  async function refreshRates() {
    if (updatingRates) return;
    if (!agency) {
      setError("Introduce datos válidos y elige una agencia disponible.");
      return;
    }
    setUpdatingRates(true);
    setError("");
    try {
      const guides = await listarGuias();
      const previous = guides.filter((item) => String(item.agencia_id) === agency).flatMap((item) => item.detalles);
      const available = previous.flatMap((item) => item.porcentaje_cobro == null ? [] : [Number(item.porcentaje_cobro)])
        .filter((value) => value >= 0 && value <= 100);
      const priorRates = [...new Set(available)].sort((a, b) => a - b).slice(0, 12).map((value) => value.toFixed(2));
      const uniqueRates = [...baseRates, ...priorRates.filter((value) => !baseRates.includes(String(Number(value))))];
      setRates(uniqueRates);
      setRate((current) => uniqueRates.includes(current) ? current : "20");
      setPreferredIds(previous.map((item) => item.producto_id));
    } catch (error) {
      setError(errorMessage(error, "No se pudieron actualizar las opciones de la guía."));
    } finally {
      setUpdatingRates(false);
    }
  }

  function addLine() {
    if (!editing && lines.length >= maxLines) {
      setError("Una guía puede tener hasta 30 líneas de productos.");
      return;
    }
    setError("");
    const line = blankLine(nextKey.current--, editing ? "" : String(Number(rate)));
    setLines([...lines, line]);
    if (editing) setLinePage(Math.floor(lines.length / maxLines));
  }

  function validation() {
    if (!number.trim() || /[\x00-\x1f\x7f]/.test(number)) {
      return editing && !number.trim() ? "El número de guía es obligatorio." : "Introduce un número de guía y notas válidos.";
    }
    if (!editing && (!agency || !validDate(date))) return "Elige una fecha y una agencia válidas.";
    if (!agencies.some((item) => String(item.id) === agency) && String(guide?.agencia_id) !== agency) {
      return agency ? "Agencia no disponible." : "Selecciona una agencia.";
    }
    if (!validDate(date)) return "Introduce una fecha válida.";
    if (!lines.length) return editing ? "La guía debe tener al menos un producto." : "Añade entre 1 y 30 productos.";
    const invalid = lines.filter((line) => !line.original?.liquidaciones_activas.length);
    if (invalid.some((line) => !line.product || !line.quantity || !line.price || !line.rate)) {
      return "Completa producto, cantidad, precio y porcentaje de cobro en cada línea.";
    }
    if (invalid.some((line) => !/^\d+$/.test(line.quantity) || Number(line.quantity) < 1 ||
        Number(line.quantity) > (editing ? 99_999_999 : 999_999) || !decimalAmount.test(line.price) ||
        !ratePattern.test(line.rate) || decimal(line.rate) > 100)) {
      return "Revisa la cantidad, el precio y el porcentaje de cada línea.";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const invalid = validation();
    if (invalid) { setError(invalid); return; }
    setPending(true);
    setError("");
    const fields = { numero_guia: number.trim(), fecha: date, agencia_id: Number(agency), observacion: editing ? notes : notes.trim() };
    const details = lines.map((line) => ({
      producto_id: Number(line.product), cantidad: Number(line.quantity), precio: decimal(line.price), porcentaje_cobro: decimal(line.rate),
    }));
    try {
      const saved = guide
        ? await actualizarGuia(guide.id, { ...fields, estado: status, detalles: lines.map((line, index) =>
            line.original?.liquidaciones_activas.length
              ? { detalle_guia_id: line.original.id, producto_id: line.original.producto_id, cantidad: line.original.cantidad,
                  precio: line.original.precio, porcentaje_cobro: line.original.porcentaje_cobro }
              : { detalle_guia_id: line.original?.id, ...details[index] }) })
        : await crearGuia({ ...fields, detalles: details });
      router.push(`/guias/${saved.id}`);
    } catch (error) {
      setError(errorMessage(error, editing ? "No se pudo guardar la guía." : "No se pudo crear la guía."));
      setPending(false);
    }
  }

  function amounts(line: DraftLine) {
    const subtotal = line.price && line.rate ? Number(line.quantity) * decimal(line.price) : NaN;
    const total = subtotal * decimal(line.rate) / 100;
    return { subtotal, total };
  }

  const total = lines.reduce((sum, line) => {
    const value = amounts(line).total;
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  const notesField = (
    <div className="agency-field guide-notes">
      <label htmlFor={`${prefix}-notes`}>{editing ? "Observación" : "Notas (opcional)"}</label>
      <input id={`${prefix}-notes`} name="notes" autoComplete="off" maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} />
    </div>
  );
  const searchField = (
    <div className="agency-field">
      <label htmlFor={`${prefix}-productquery`}>Buscar productos por nombre o código</label>
      <input id={`${prefix}-productquery`} name="productquery" autoComplete="off" maxLength={80} value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setFilter(query.trim()); } }} />
    </div>
  );

  return (
    <>
      {guide ? <h1 className="workspace-title">Editar guía {guide.numero_guia}</h1> :
        <div className="guide-page-heading">
          <div>
            <h1 className="workspace-title">Crear una guía</h1>
            <p className="workspace-intro">Registra una entrega con sus productos y los importes de cobranza de la agencia.</p>
          </div>
          <Link className="button button-secondary" href={back}>Volver a guías</Link>
        </div>}
      <form className="workspace-panel luxel-draft guide-form" onSubmit={submit} noValidate>
        {!editing && <h2 className="agency-form-heading">Detalles de la entrega</h2>}
        <div className="guide-details-grid">
          <div className="agency-field">
            <label htmlFor={`${prefix}-number`}>{editing ? "N° de guía" : "Número de guía"}</label>
            <input id={`${prefix}-number`} name="number" autoComplete="off" maxLength={10} required value={number} onChange={(event) => setNumber(event.target.value)} />
          </div>
          <div className="agency-field">
            <label htmlFor={`${prefix}-date`}>{editing ? "Fecha" : "Fecha de entrega"}</label>
            <input id={`${prefix}-date`} name="date" type="date" autoComplete="off" required value={date} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div className="agency-field">
            <label htmlFor={`${prefix}-agency`}>Agencia</label>
            <select id={`${prefix}-agency`} name="agency" className={editing ? undefined : "luxel-required-choice"} required
              value={agency} disabled={updatingRates} onChange={(event) => {
                setAgency(event.target.value);
                setPreferredIds([]);
                setRates(baseRates);
                setRate((current) => baseRates.includes(current) ? current : "20");
              }}>
              {!editing && <option value="">Elige una agencia</option>}
              {guide && !agencies.some((item) => item.id === guide.agencia_id) &&
                <option value={guide.agencia_id}>Agencia #{guide.agencia_id}</option>}
              {agencies.map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}
            </select>
            {!editing && <button className="button button-secondary" type="button" disabled={updatingRates} onClick={refreshRates}>
              Actualizar tasas de la agencia
            </button>}
          </div>
          <div className="agency-field">
            {editing ? <>
              <label htmlFor={`${prefix}-status`}>Estado</label>
              <select id={`${prefix}-status`} name="status" value={status} onChange={(event) => setStatus(event.target.value as EstadoGuia)}>
                {editableStates.map((state) => <option key={state} value={state}>{ESTADO_GUIA_LABEL[state]}</option>)}
              </select>
            </> : <>
              <label htmlFor={`${prefix}-defaultrate`}>Tasa de cobranza sugerida</label>
              <select id={`${prefix}-defaultrate`} name="defaultrate" value={rate} onChange={(event) => setRate(event.target.value)}>
                {rates.map((value) => <option key={value} value={value}>{value}%</option>)}
              </select>
            </>}
          </div>
        </div>
        {editing ? <>
          {notesField}
          <h2 className="agency-form-heading">Productos entregados</h2>
          <div>
            {visibleLines.filter((line) => line.original?.liquidaciones_activas.length).map((line) => (
              <div key={line.key} className="guide-line-card">
                <div><strong>{productById.get(line.product)?.nombre ?? `Producto #${line.product}`}</strong><p>Línea liquidada</p></div>
                <div><span>Cantidad</span><p>{line.quantity}</p></div>
                <div><span>Precio público</span><p>{line.price || "—"}</p></div>
                <div><span>% Cobro agencia</span><p>{line.rate ? `${line.rate}%` : "—"}</p></div>
                <div><span>Subtotal</span><p>{Number.isFinite(amounts(line).total) ? amounts(line).total.toFixed(2) : "—"}</p></div>
              </div>
            ))}
          </div>
          {searchField}
        </> : <>
          <p className="guide-hint">Elige una agencia y luego actualiza sus tasas. Cada producto puede tener su propia tasa.</p>
          <div className="guide-section-heading">
            <h2 className="agency-form-heading">Productos entregados</h2><span className="guide-hint">Hasta 30 líneas</span>
          </div>
          <div className="guide-product-filter">
            {searchField}
            <div className="guide-filter-actions">
              <button className="button button-secondary" type="button" onClick={() => setFilter(query.trim())}>Buscar productos</button>
              <button className="button button-secondary" type="button" onClick={() => { setQuery(""); setFilter(""); }}>Mostrar todos los productos</button>
            </div>
          </div>
        </>}
        <div className="guide-lines">
          {visibleLines.filter((line) => !line.original?.liquidaciones_activas.length).map((line) => {
            const { subtotal, total } = amounts(line);
            const unit = line.price && line.rate ? decimal(line.price) * decimal(line.rate) / 100 : NaN;
            return (
              <div key={line.key} className={`guide-line-card${editing ? " flow-line-card" : ""}`}>
                <div className="guide-line-product">
                  {!editing && <span>Producto</span>}
                  <select className="luxel-required-choice" aria-label="Producto" value={line.product} required onChange={(event) => selectProduct(line, event.target.value)}>
                    <option value="">{editing ? "Selecciona…" : "Elige un producto"}</option>
                    {line.product && !productById.has(line.product) && <option value={line.product}>Producto #{line.product}</option>}
                    {options.map((product) => <option key={product.id} value={product.id}>{product.nombre}</option>)}
                  </select>
                </div>
                <div className="guide-line-field">{!editing && <span>Cantidad</span>}
                  <input className={editing ? undefined : "luxel-calc-qty"} aria-label="Cantidad" inputMode="numeric" autoComplete="off"
                    maxLength={editing ? 8 : 6} required value={line.quantity} onChange={(event) => updateLine(line.key, { quantity: event.target.value })} />
                </div>
                <div className="guide-line-field">{!editing && <span>Precio al público (PEN)</span>}
                  <input className={editing ? undefined : "luxel-calc-price"} aria-label={editing ? "Precio público" : "Precio al público en PEN"}
                    inputMode="decimal" autoComplete="off" maxLength={11} required value={line.price}
                    onChange={(event) => updateLine(line.key, { price: event.target.value })} />
                </div>
                <div className="guide-line-field">{!editing && <span>Tasa de agencia (%)</span>}
                  <input className={editing ? undefined : "luxel-calc-rate"} aria-label={editing ? "% Cobro agencia" : "Porcentaje de cobranza de la agencia"}
                    inputMode="decimal" autoComplete="off" maxLength={6} required value={line.rate}
                    onChange={(event) => updateLine(line.key, { rate: event.target.value })} />
                </div>
                <div className="guide-line-result">
                  <span>{editing ? "Subtotal público" : "Subtotal al público (PEN)"}</span>
                  <span className={editing ? undefined : "luxel-calc-subtotal"}>{Number.isFinite(subtotal) ? subtotal.toFixed(2) : "—"}</span>
                </div>
                {editing && <div className="guide-line-result">
                  <span>Precio agencia</span><span>{Number.isFinite(unit) ? unit.toFixed(2) : "—"}</span>
                </div>}
                <div className="guide-line-result">
                  <span>{editing ? "Subtotal" : "Total de agencia (PEN)"}</span>
                  <span className={editing ? undefined : "luxel-calc-agency"}>{Number.isFinite(total) ? total.toFixed(2) : "—"}</span>
                </div>
                <button className="guide-remove" type="button" onClick={() => setLines(lines.filter((item) => item.key !== line.key))}>
                  {editing ? "Quitar" : "Quitar línea"}
                </button>
              </div>
            );
          })}
        </div>
        {editing ? <>
          {lastPage > 0 && <div className="agency-pager line-pager">
            <button type="button" className="button button-secondary" disabled={!page} onClick={() => setLinePage(page - 1)}>Página anterior</button>
            <p>{page + 1} / {lastPage + 1}</p>
            <button type="button" className="button button-secondary" disabled={page === lastPage} onClick={() => setLinePage(page + 1)}>Página siguiente</button>
          </div>}
          <div className="guide-total"><strong>Total a cobrar</strong><p>{total.toFixed(2)}</p></div>
          <div><div className="detail-actions">
            <button className="button button-secondary" type="button" onClick={() => setFilter(query.trim())}>Buscar productos</button>
            <button className="button button-secondary" type="button" onClick={addLine}>+ Añadir producto</button>
            <Link className="button button-secondary" href={back}>Cancelar</Link>
            <button className="button" type="submit" disabled={pending}>Guardar cambios</button>
          </div></div>
        </> : <>
          <p className="guide-hint">{catalogNote}</p>
          <button className="button button-secondary guide-add" type="button" onClick={addLine}>+ Añadir producto</button>
          {notesField}
          <div className="guide-total"><strong>Total a cobrar a la agencia (PEN)</strong><p className="luxel-calc-total">{total.toFixed(2)}</p></div>
          <div className="controls agency-form-actions"><button className="button" type="submit" disabled={pending}>Crear guía</button></div>
        </>}
        <Status error={error} />
      </form>
    </>
  );
}
