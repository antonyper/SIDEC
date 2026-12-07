import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthContext";
import { Loading, ResourceError, Status } from "./Feedback";
import { useResource } from "./use-resource";
import { decimal, decimalAmount, errorMessage, isoDate, recordId, todayInLima, validDate } from "@/lib/flow-format";
import {
  actualizarMovimiento, esMovimientoManualEditable, listarMovimientosPorProducto, registrarMovimiento,
  type MovimientoInventario, type MovimientoInventarioUpdateInput,
} from "@/lib/inventario";
import { obtenerProducto } from "@/lib/productos";

export function MovementForm({ editing = false }: { editing?: boolean }) {
  const { usuario } = useAuth();
  const params = useParams<{ id: string; movId?: string }>();
  const id = recordId(params.id);
  const movId = recordId(params.movId);
  const back = id ? `/inventario/${id}` : "/inventario";
  const title = editing ? "Editar movimiento" : "Registrar movimiento";
  const { data, loading, error } = useResource(`${id}:${movId}`, async () => {
    if (usuario?.rol !== "ADMIN") throw new Error("Se requiere acceso de administrador.");
    if (!id) throw new Error("Producto no disponible.");
    await obtenerProducto(id);
    if (!editing) return {};
    const movements = await listarMovimientosPorProducto(id);
    const movement = movements.find((item) => item.id === movId && esMovimientoManualEditable(item));
    if (!movement) throw new Error("Movimiento no disponible.");
    return { movement };
  });
  if (loading) return <Loading />;
  if (!data) return <ResourceError title={title} back={back} error={error} />;
  return <MovementDraft key={`${id}:${movId}`} id={id} back={back} title={title} movement={data.movement} />;
}

function MovementDraft({ id, movement, back, title }: {
  id: number;
  movement?: MovimientoInventario;
  back: string;
  title: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const type = fields.get("type");
    const quantity = String(fields.get("quantity") ?? "").trim();
    const date = String(fields.get("date") ?? "");
    const notes = String(fields.get("notes") ?? "").trim();
    if ((type !== "INGRESO" && type !== "STOCK_INICIAL") || notes.length > 500) {
      setError("Revisa los datos del movimiento.");
      return;
    }
    if (!quantity || !Number.isFinite(decimal(quantity)) || !validDate(date)) {
      setError("Introduce una cantidad y una fecha válidas.");
      return;
    }
    if (!decimalAmount.test(quantity) || decimal(quantity) <= 0) {
      setError("Producto o cantidad no válidos.");
      return;
    }
    setError("");
    setPending(true);
    const payload: MovimientoInventarioUpdateInput = { tipo: type, cantidad: decimal(quantity), fecha: date, observacion: notes || null };
    try {
      if (movement) await actualizarMovimiento(movement.id, payload);
      else await registrarMovimiento({ ...payload, producto_id: id });
      router.replace(back);
    } catch (error) {
      setError(errorMessage(error, "No se pudo guardar el movimiento."));
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="workspace-title">{title}</h1>
      <div className="detail-kicker"><p>ID del producto</p><p>{id}</p></div>
      <form className="workspace-panel agency-form" onSubmit={submit} noValidate>
        <h2 className="agency-form-heading">Detalles del movimiento</h2>
        <div className="agency-field">
          <label htmlFor="movement-form-type">Tipo de movimiento</label>
          <select id="movement-form-type" name="type" defaultValue={movement?.tipo ?? "INGRESO"} required>
            <option value="INGRESO">Stock recibido</option>
            <option value="STOCK_INICIAL">Stock inicial</option>
          </select>
        </div>
        <div className="agency-field">
          <label htmlFor="movement-form-quantity">Cantidad</label>
          <input id="movement-form-quantity" name="quantity" inputMode="decimal" autoComplete="off" maxLength={11}
            defaultValue={movement?.cantidad == null ? "" : Number(movement.cantidad).toFixed(2)} required />
        </div>
        <div className="agency-field">
          <label htmlFor="movement-form-date">Fecha</label>
          <input id="movement-form-date" name="date" type="date" autoComplete="off" defaultValue={movement ? isoDate(movement.fecha) : todayInLima()} required />
        </div>
        <div className="agency-field">
          <label htmlFor="movement-form-notes">Notas</label>
          <input id="movement-form-notes" name="notes" autoComplete="off" maxLength={500} defaultValue={movement?.observacion ?? ""} />
        </div>
        <div className="controls agency-form-actions">
          <button className="button" type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar movimiento"}</button>
          <Link className="button button-secondary" href={back}>Cancelar</Link>
        </div>
        <div className="agency-form-status"><Status error={error} /></div>
      </form>
    </>
  );
}
