import Link from "next/link";
import type { ReactNode } from "react";
import { obtenerCobranza, type Cobranza } from "@/lib/cobranzas";
import { recordId } from "@/lib/flow-format";
import { readResource, serverGet } from "@/lib/server-api";
import { Status } from "./Feedback";

export async function CollectionRecord({ id, title, children }: {
  id: string;
  title: string;
  children: (collection: Cobranza) => ReactNode;
}) {
  const collectionId = recordId(id);
  if (!collectionId) return <h1 className="workspace-title">Página no encontrada</h1>;
  const { data, error } = await readResource(() => obtenerCobranza(collectionId, serverGet));
  if (data) return children(data);

  return (
    <>
      <Link className="button button-secondary record-back" href="/cobranzas">Volver a la lista</Link>
      <h1 className="workspace-title">{title}</h1>
      <Status error={error} />
    </>
  );
}
