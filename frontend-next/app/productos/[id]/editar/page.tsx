"use client";

import { useParams } from "next/navigation";
import { Loading, ResourceError } from "@/components/flows/Feedback";
import { ProductForm } from "@/components/flows/ProductForm";
import { useResource } from "@/components/flows/use-resource";
import { recordId } from "@/lib/flow-format";
import { obtenerProducto } from "@/lib/productos";

export default function EditarProductoPage() {
  const id = recordId(useParams<{ id: string }>().id);
  const { data, loading, error } = useResource(id, () => obtenerProducto(id));
  if (loading) return <Loading />;
  if (!data) return <ResourceError title="Editar producto" back="/productos" error={error} />;
  return <ProductForm key={id} product={data} />;
}
