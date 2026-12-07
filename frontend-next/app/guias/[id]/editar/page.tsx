"use client";

import { useParams } from "next/navigation";
import { GuideForm } from "@/components/flows/GuideForm";
import { ResourceError } from "@/components/flows/Feedback";
import { recordId } from "@/lib/flow-format";

export default function EditarGuiaPage() {
  const id = recordId(useParams<{ id: string }>().id);
  return id ? <GuideForm id={id} /> : <ResourceError title="Editar guía" back="/guias" error="La guía no existe." />;
}
