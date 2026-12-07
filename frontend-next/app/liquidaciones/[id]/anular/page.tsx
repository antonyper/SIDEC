"use client";

import { useParams } from "next/navigation";
import { Loading, ResourceError } from "@/components/flows/Feedback";
import { ConfirmRecord } from "@/components/flows/Record";
import { useResource } from "@/components/flows/use-resource";
import { recordId } from "@/lib/flow-format";
import { anularLiquidacion, ESTADO_LIQUIDACION_LABEL, obtenerLiquidacion } from "@/lib/liquidaciones";

export default function AnularLiquidacionPage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { data, loading, error } = useResource(id, () => obtenerLiquidacion(id));
  if (loading) return <Loading />;
  const back = id ? `/liquidaciones/${id}` : "/liquidaciones";
  if (!data || data.estado !== "LIQUIDADO") {
    return <ResourceError title="Anular liquidación" back={back} error={error ?? "La liquidación ya está anulada."} />;
  }
  return <ConfirmRecord key={id} title={`¿Anular la liquidación #${id}?`}
    description="También se anulará la cobranza asociada. Esta acción no se puede deshacer."
    status={ESTADO_LIQUIDACION_LABEL[data.estado]} label="Anular liquidación" back={back} danger
    save={() => anularLiquidacion(id)} fallback="No se pudo anular la liquidación." />;
}
