import Link from "next/link";
import { CollectionRecord } from "@/components/flows/CollectionRecord";
import { Status } from "@/components/flows/Feedback";
import { Fact } from "@/components/flows/Record";
import { ESTADO_COBRANZA_LABEL } from "@/lib/cobranzas";
import { money } from "@/lib/flow-format";

export default async function CobranzaDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CollectionRecord id={id} title="Cobranza">
      {(collection) => (
        <>
          <h1 className="workspace-title">{collection.agencia_nombre || "Cobranza"}</h1>
          <p className="workspace-intro">Saldo y estado de pago de la cobranza</p>
          <section className="detail-panel">
            <div className="detail-facts">
              <div className="detail-fact"><span>Total de cobranza</span><span>{money(collection.monto)}</span></div>
              <div className="detail-fact"><span>Pagado</span><span>{money(collection.monto_pagado)}</span></div>
              <div className="detail-fact"><span>Pendiente</span><span>{money(collection.monto_pendiente)}</span></div>
              <Fact label="Estado">{ESTADO_COBRANZA_LABEL[collection.estado]}</Fact>
            </div>
            <div className="detail-actions">
              <Link className="button" href={`/cobranzas/${collection.id}/pago`}>Registrar pago</Link>
            </div>
            <Status />
          </section>
        </>
      )}
    </CollectionRecord>
  );
}
