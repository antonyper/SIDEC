import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { obtenerCobranza, type Cobranza } from "@/lib/cobranzas";
import { recordId } from "@/lib/flow-format";
import { Loading, Status } from "./Feedback";
import { useResource } from "./use-resource";

export function CollectionRecord({ title, children }: {
  title: string;
  children: (collection: Cobranza) => ReactNode;
}) {
  const id = recordId(useParams<{ id: string }>().id);
  const { data, loading, error } = useResource(id, () => id ? obtenerCobranza(id) : Promise.resolve(undefined));
  if (!id) return <h1 className="workspace-title">Página no encontrada</h1>;
  if (loading) return <Loading />;
  if (data) return children(data);

  return (
    <>
      <Link className="button button-secondary record-back" href="/cobranzas">Volver a la lista</Link>
      <h1 className="workspace-title">{title}</h1>
      <Status error={error} />
    </>
  );
}
