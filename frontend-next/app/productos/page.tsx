"use client";

import Link from "next/link";
import { Loading, Status } from "@/components/flows/Feedback";
import { Pager, RegisterMeta, RegisterTable, SearchForm, paginate, useRegisterQuery } from "@/components/flows/Register";
import { useResource } from "@/components/flows/use-resource";
import { matchesQuery, money } from "@/lib/flow-format";
import { listarProductos } from "@/lib/productos";

const options = [["ACTIVO", "Activo"], ["INACTIVO", "Inactivo"]] as const;

export default function ProductosPage() {
  const { q, status, requestedPage } = useRegisterQuery();
  const { data, loading, error } = useResource("products", listarProductos);
  const activeStatus = options.some(([value]) => value === status) ? status : "";
  const matching = (data ?? []).filter((product) => (!activeStatus || product.estado === activeStatus) &&
    matchesQuery(q, product.codigo, product.nombre, product.categoria));
  const { rows, page, total, hasNext } = paginate(matching, requestedPage);

  return (
    <>
      <div className="agency-page-heading">
        <div className="agency-heading-copy">
          <h1 className="workspace-title">Productos</h1>
          <p className="workspace-intro">Gestiona el catálogo y los precios.</p>
        </div>
        <Link href="/productos/nuevo" className="button agency-create">Nuevo producto</Link>
      </div>
      <SearchForm id="products" className="agency-filters product-filters" q={q} label="Buscar productos"
        status={activeStatus} options={options} submitLabel="Aplicar filtros" />
      {loading ? <Loading /> : <>
        <RegisterMeta label="Productos" total={total} page={page} />
        <RegisterTable label="Productos" className="product-table" columns={["Código", "Producto", "Categoría", "Precio", "Estado"]}
          rows={rows.map((product) => ({
            href: `/productos/${product.id}`,
            cells: [product.codigo, product.nombre, product.categoria ?? "—",
              product.precio == null ? "—" : money(product.precio), product.estado === "ACTIVO" ? "Activo" : "Inactivo"],
          }))} />
        <Pager page={page} hasNext={hasNext} endMessage="No hay más productos." />
      </>}
      <Status error={error} />
    </>
  );
}
