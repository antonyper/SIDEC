"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/ui/PageHeader";
import SearchSelect from "@/components/ui/SearchSelect";
import { ApiError } from "@/lib/http";
import { listarAgencias, type AgenciaListItem } from "@/lib/agencias";
import { listarGuias, type Guia } from "@/lib/guias";
import {
  crearLiquidacion,
  obtenerGuiaParaLiquidar,
  type DetalleLiquidacionInput,
  type GuiaParaLiquidar,
} from "@/lib/liquidaciones";

type EstadoEnvio = "pendiente" | "guardando" | "ok" | "error";

type ResultadoGuia = {
  estado: EstadoEnvio;
  mensaje?: string;
  liquidacionId?: number;
};

function hoy(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function LiquidarPorAgenciaPage() {
  const router = useRouter();

  const [agencias, setAgencias] = useState<AgenciaListItem[]>([]);
  const [agenciaId, setAgenciaId] = useState("");
  const [fecha, setFecha] = useState(hoy());
  const [observacion, setObservacion] = useState("");

  const [grupos, setGrupos] = useState<GuiaParaLiquidar[]>([]);
  const [excluidas, setExcluidas] = useState<Set<number>>(new Set());
  const [excluidosDetalle, setExcluidosDetalle] = useState<Set<number>>(new Set());
  const [devoluciones, setDevoluciones] = useState<Record<number, string>>({});
  const [precios, setPrecios] = useState<Record<number, string>>({});
  const [porcentajesCobro, setPorcentajesCobro] = useState<Record<number, string>>({});
  const [pagosACuenta, setPagosACuenta] = useState<Record<number, string>>({});
  const [resultados, setResultados] = useState<Record<number, ResultadoGuia>>({});

  const [cargando, setCargando] = useState(false);
  const [guardandoTodo, setGuardandoTodo] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    listarAgencias({ estado: "ACTIVO" }).then(setAgencias).catch(() => {});
  }, []);

  useEffect(() => {
    if (!agenciaId) {
      setGrupos([]);
      return;
    }
    setCargando(true);
    setError("");

    listarGuias()
      .then((todas) => {
        const pendientes = todas.filter(
          (g: Guia) =>
            g.agencia_id === Number(agenciaId) &&
            (g.estado === "EN_VENTA" || g.estado === "PENDIENTE_LIQUIDACION" || g.estado === "PARCIALMENTE_LIQUIDADA")
        );
        return Promise.all(pendientes.map((g) => obtenerGuiaParaLiquidar(g.id)));
      })
      .then((datos) => {
        const conDetalles = datos.filter((g) => g.detalles.length > 0);
        setGrupos(conDetalles);
        setDevoluciones(
          Object.fromEntries(conDetalles.flatMap((g) => g.detalles.map((d) => [d.detalle_guia_id, "0"])))
        );
        setPrecios(
          Object.fromEntries(
            conDetalles.flatMap((g) => g.detalles.map((d) => [d.detalle_guia_id, String(d.precio_a_liquidar)]))
          )
        );
        setPorcentajesCobro(
          Object.fromEntries(
            conDetalles.flatMap((g) => g.detalles.map((d) => [d.detalle_guia_id, String(d.porcentaje_cobro)]))
          )
        );
        setPagosACuenta({});
        setExcluidas(new Set());
        setExcluidosDetalle(new Set());
        setResultados({});
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "No se pudieron cargar las guías de la agencia."))
      .finally(() => setCargando(false));
  }, [agenciaId]);

  const guiasIncluidas = useMemo(() => grupos.filter((g) => !excluidas.has(g.guia_id)), [grupos, excluidas]);

  function detallesIncluidosDeGuia(guia: GuiaParaLiquidar) {
    return guia.detalles.filter((d) => !excluidosDetalle.has(d.detalle_guia_id));
  }

  function resumenGuia(guia: GuiaParaLiquidar) {
    const filas = detallesIncluidosDeGuia(guia).map((d) => {
      const devuelta = Number(devoluciones[d.detalle_guia_id] || 0);
      const vendida = Math.max(d.cantidad - devuelta, 0);
      const precioUnitario = Number(precios[d.detalle_guia_id] ?? d.precio_a_liquidar);
      return { detalle_guia_id: d.detalle_guia_id, vendida, total: vendida * precioUnitario };
    });
    const total = filas.reduce((acc, f) => acc + f.total, 0);
    return { total, filas };
  }

  function quitarGuia(guiaId: number) {
    setExcluidas((prev) => new Set(prev).add(guiaId));
  }

  function quitarProducto(detalleGuiaId: number) {
    setExcluidosDetalle((prev) => new Set(prev).add(detalleGuiaId));
  }

  function handlePorcentajeCobroChange(d: { detalle_guia_id: number; precio: number }, valor: string) {
    setPorcentajesCobro((prev) => ({ ...prev, [d.detalle_guia_id]: valor }));
    const pct = Number(valor);
    if (Number.isFinite(pct)) {
      const nuevoPrecio = (d.precio * pct) / 100;
      setPrecios((prev) => ({ ...prev, [d.detalle_guia_id]: nuevoPrecio.toFixed(2) }));
    }
  }

  async function handleLiquidarTodas() {
    setGuardandoTodo(true);
    setError("");

    for (const guia of guiasIncluidas) {
      if (resultados[guia.guia_id]?.estado === "ok") continue;

      const detallesGuia = detallesIncluidosDeGuia(guia);
      if (detallesGuia.length === 0) {
        setResultados((prev) => ({
          ...prev,
          [guia.guia_id]: { estado: "error", mensaje: "Quitaste todos los productos de esta guía." },
        }));
        continue;
      }

      setResultados((prev) => ({ ...prev, [guia.guia_id]: { estado: "guardando" } }));

      const detalles: DetalleLiquidacionInput[] = detallesGuia.map((d) => ({
        detalle_guia_id: d.detalle_guia_id,
        cantidad_devuelta: Number(devoluciones[d.detalle_guia_id] || 0),
        precio_a_liquidar: Number(precios[d.detalle_guia_id] ?? d.precio_a_liquidar),
      }));
      const pagoACuenta = pagosACuenta[guia.guia_id];

      try {
        const liquidacion = await crearLiquidacion({
          fecha,
          guia_id: guia.guia_id,
          observacion: observacion || undefined,
          detalles,
          pago_a_cuenta: pagoACuenta ? Number(pagoACuenta) : undefined,
        });
        setResultados((prev) => ({
          ...prev,
          [guia.guia_id]: { estado: "ok", liquidacionId: liquidacion.id },
        }));
      } catch (err) {
        setResultados((prev) => ({
          ...prev,
          [guia.guia_id]: {
            estado: "error",
            mensaje: err instanceof ApiError ? err.message : "No se pudo liquidar esta guía.",
          },
        }));
      }
    }

    setGuardandoTodo(false);
  }

  const totalGeneral = guiasIncluidas.reduce((acc, g) => acc + resumenGuia(g).total, 0);
  const pendientesPorEnviar = guiasIncluidas.filter((g) => resultados[g.guia_id]?.estado !== "ok").length;

  return (
    <>
      <PageHeader title="Liquidar por agencia" subtitle="Liquidaciones" />
      <div className="page" style={{ width: "min(1480px, 100%)" }}>
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="form-grid cols-2">
            <label className="field">
              Agencia *
              <SearchSelect
                items={agencias}
                value={agenciaId}
                onChange={setAgenciaId}
                getId={(a) => String(a.id)}
                getLabel={(a) => a.nombre}
                placeholder="Escribe para buscar una agencia…"
                required
              />
            </label>
            <label className="field">
              Fecha de liquidación *
              <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} required />
            </label>
            <label className="field" style={{ gridColumn: "1 / -1" }}>
              Observación (se aplica a todas las liquidaciones de este lote)
              <textarea className="input" value={observacion} onChange={(e) => setObservacion(e.target.value)} />
            </label>
          </div>
        </div>

        {error && <p className="error-banner">{error}</p>}

        {cargando ? (
          <p className="empty-state">Cargando guías pendientes de la agencia…</p>
        ) : !agenciaId ? (
          <p className="empty-state">Selecciona una agencia para ver sus guías pendientes de liquidación.</p>
        ) : guiasIncluidas.length === 0 ? (
          <p className="empty-state">Esta agencia no tiene guías pendientes de liquidación.</p>
        ) : (
          <>
            {guiasIncluidas.map((guia) => {
              const detallesGuia = detallesIncluidosDeGuia(guia);
              const resumen = resumenGuia(guia);
              const resultado = resultados[guia.guia_id];
              const yaLiquidada = resultado?.estado === "ok";
              const guardandoEsta = resultado?.estado === "guardando";

              return (
                <div className="card" key={guia.guia_id} style={{ marginBottom: 20 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                    <h2>
                      {guia.numero_guia} <span style={{ color: "var(--muted)", fontWeight: 400 }}>— {guia.fecha}</span>
                    </h2>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {yaLiquidada && (
                        <>
                          <span className="badge badge-ok">Liquidada</span>
                          <Link href={`/liquidaciones/${resultado.liquidacionId}`} className="btn btn-secondary btn-sm">
                            Ver liquidación
                          </Link>
                        </>
                      )}
                      {resultado?.estado === "error" && <span className="badge badge-off">{resultado.mensaje}</span>}
                      {!yaLiquidada && (
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => quitarGuia(guia.guia_id)}>
                          Quitar guía
                        </button>
                      )}
                    </div>
                  </div>

                  {detallesGuia.length === 0 ? (
                    <p className="empty-state">Quitaste todos los productos de esta guía.</p>
                  ) : (
                  <div className="table-wrap" style={{ marginBottom: 12 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th className="num">Entregado</th>
                          <th style={{ textAlign: "center" }}>Devoluciones</th>
                          <th className="num">Vendido</th>
                          <th className="num" style={{ whiteSpace: "nowrap" }}>
                            % Venta
                          </th>
                          <th className="num" style={{ whiteSpace: "nowrap" }}>
                            Precio
                          </th>
                          <th className="num" style={{ whiteSpace: "nowrap" }}>
                            % Cobro agencia
                          </th>
                          <th className="num" style={{ whiteSpace: "nowrap", minWidth: 140 }}>
                            Precio a liquidar
                          </th>
                          <th className="num">Subtotal</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {detallesGuia.map((d) => {
                          const fila = resumen.filas.find((f) => f.detalle_guia_id === d.detalle_guia_id);
                          return (
                            <tr key={d.detalle_guia_id}>
                              <td>{d.producto}</td>
                              <td className="num">{d.cantidad}</td>
                              <td style={{ textAlign: "center" }}>
                                <input
                                  className="input"
                                  type="number"
                                  min="0"
                                  max={d.cantidad}
                                  disabled={yaLiquidada}
                                  style={{ textAlign: "center", width: "100%", minHeight: 38 }}
                                  value={devoluciones[d.detalle_guia_id] ?? "0"}
                                  onChange={(e) =>
                                    setDevoluciones((prev) => ({ ...prev, [d.detalle_guia_id]: e.target.value }))
                                  }
                                />
                              </td>
                              <td className="num">{fila?.vendida ?? 0}</td>
                              <td className="num" style={{ whiteSpace: "nowrap" }}>
                                {d.cantidad > 0 ? `${(((fila?.vendida ?? 0) / d.cantidad) * 100).toFixed(0)}%` : "—"}
                              </td>
                              <td className="num" style={{ whiteSpace: "nowrap" }}>
                                S/ {d.precio.toFixed(2)}
                              </td>
                              <td>
                                <input
                                  className="input"
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  disabled={yaLiquidada}
                                  style={{ textAlign: "right", width: "100%", minHeight: 38 }}
                                  value={porcentajesCobro[d.detalle_guia_id] ?? String(d.porcentaje_cobro)}
                                  onChange={(e) => handlePorcentajeCobroChange(d, e.target.value)}
                                />
                              </td>
                              <td style={{ minWidth: 140 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                  <span style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>S/</span>
                                  <input
                                    className="input"
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    disabled={yaLiquidada}
                                    style={{ textAlign: "right", width: "100%", minWidth: 90, minHeight: 38 }}
                                    value={precios[d.detalle_guia_id] ?? String(d.precio_a_liquidar)}
                                    onChange={(e) =>
                                      setPrecios((prev) => ({ ...prev, [d.detalle_guia_id]: e.target.value }))
                                    }
                                  />
                                </div>
                              </td>
                              <td className="num">S/ {(fila?.total ?? 0).toFixed(2)}</td>
                              <td>
                                {!yaLiquidada && detallesGuia.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => quitarProducto(d.detalle_guia_id)}
                                  >
                                    Quitar
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  )}

                  <div className="stat-grid" style={{ marginBottom: 0 }}>
                    <div className="stat-card">
                      <span>Total a cobrar</span>
                      <strong>S/ {resumen.total.toFixed(2)}</strong>
                    </div>
                    <div className="stat-card">
                      <span>Pago a cuenta (opcional)</span>
                      <input
                        className="input"
                        type="number"
                        step="0.01"
                        min="0"
                        max={resumen.total}
                        disabled={yaLiquidada}
                        placeholder="Dejar vacío si se cobra todo"
                        value={pagosACuenta[guia.guia_id] ?? ""}
                        onChange={(e) =>
                          setPagosACuenta((prev) => ({ ...prev, [guia.guia_id]: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                  {guardandoEsta && <p style={{ marginTop: 10, color: "var(--muted)" }}>Guardando…</p>}
                </div>
              );
            })}

            <div className="card" style={{ marginBottom: 20 }}>
              <div className="stat-grid" style={{ marginBottom: 0 }}>
                <div className="stat-card">
                  <span>Guías a liquidar</span>
                  <strong>{guiasIncluidas.length}</strong>
                </div>
                <div className="stat-card">
                  <span>Total general a cobrar</span>
                  <strong>S/ {totalGeneral.toFixed(2)}</strong>
                </div>
              </div>
            </div>

            <div className="form-actions" style={{ marginTop: 24 }}>
              <button type="button" className="btn btn-secondary" onClick={() => router.push("/liquidaciones")}>
                Volver
              </button>
              <button
                type="button"
                className="btn"
                onClick={handleLiquidarTodas}
                disabled={guardandoTodo || pendientesPorEnviar === 0}
              >
                {guardandoTodo ? "Liquidando…" : `Liquidar ${pendientesPorEnviar} guía${pendientesPorEnviar === 1 ? "" : "s"}`}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
