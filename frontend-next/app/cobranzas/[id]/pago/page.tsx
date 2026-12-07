"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CollectionRecord } from "@/components/flows/CollectionRecord";
import { Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { ESTADO_COBRANZA_LABEL, obtenerCobranza, registrarPago, type Cobranza } from "@/lib/cobranzas";
import { decimal, errorMessage, money } from "@/lib/flow-format";

export default function CobranzaPagoPage() {
  return (
    <CollectionRecord title="Registrar pago">
      {(collection) => <PaymentForm key={collection.id} collection={collection} />}
    </CollectionRecord>
  );
}

function PaymentForm({ collection }: { collection: Cobranza }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const back = `/cobranzas/${collection.id}`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = typed.trim();
    if (!/^-?\d{1,8}(?:[.,]\d+)?$/.test(value)) {
      setError("Introduce un importe válido.");
      return;
    }
    if (/[.,]\d{3,}$/.test(value)) {
      setError("Usa como máximo dos decimales.");
      return;
    }

    setPending(true);
    setError("");
    try {
      const { monto } = await obtenerCobranza(collection.id);
      const amount = decimal(value);
      if (value.startsWith("-") || amount > Number(monto)) {
        setError("El importe pagado debe estar entre cero y el total de la cobranza.");
        setPending(false);
        return;
      }
      await registrarPago(collection.id, amount);
      router.replace(back);
    } catch (error) {
      setError(errorMessage(error, "No se pudo registrar el pago."));
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="workspace-title">Registrar pago</h1>
      <p className="workspace-intro">{collection.agencia_nombre || "Cobranza"}</p>
      <section className="detail-panel payment-summary">
        <div className="detail-facts">
          <div className="detail-fact"><span>Total de cobranza</span><span>{money(collection.monto)}</span></div>
          <div className="detail-fact"><span>Pagado hasta ahora</span><span>{money(collection.monto_pagado)}</span></div>
          <Fact label="Estado">{ESTADO_COBRANZA_LABEL[collection.estado]}</Fact>
        </div>
      </section>
      <form className="workspace-panel payment-form" method="POST" onSubmit={submit} noValidate>
        <h2>Importe del pago</h2>
        <label htmlFor="total-paid">Total pagado después de este pago</label>
        <input id="total-paid" name="monto_pagado" type="text" inputMode="decimal" maxLength={11}
          value={typed} onChange={(event) => setTyped(event.target.value)} />
        <div className="detail-actions">
          <button className="button" type="submit" disabled={pending}>Guardar pago</button>
          <Link className="button button-secondary" href={back}>Cancelar</Link>
        </div>
        <Status error={error} />
      </form>
    </>
  );
}
