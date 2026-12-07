import Link from "next/link";
import { Status } from "@/components/flows/Feedback";
import { RegisterMeta, RegisterTable, SearchForm, paginate, registerQuery, type RegisterSearchParams } from "@/components/flows/Register";
import { Pager } from "@/components/flows/Pager";
import { readResource, serverGet } from "@/lib/server-api";
import { matchesQuery, money } from "@/lib/flow-format";
import { listarProductos } from "@/lib/productos";

const options = [["ACTIVO", "Activo"], ["INACTIVO", "Inactivo"]] as const;

export default async function ProductosPage({ searchParams }: { searchParams: Promise<RegisterSearchParams> }) {
  const { q, status, requestedPage } = registerQuery(await searchParams);
  const { data, error } = await readResource(() => listarProductos({}, serverGet));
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
      <RegisterMeta label="Productos" total={total} page={page} />
      <RegisterTable label="Productos" className="product-table" columns={["Código", "Producto", "Categoría", "Precio", "Estado"]}
        rows={rows.map((product) => ({
          href: `/productos/${product.id}`,
          cells: [product.codigo, product.nombre, product.categoria ?? "—",
            product.precio == null ? "—" : money(product.precio), product.estado === "ACTIVO" ? "Activo" : "Inactivo"],
        }))} />
      <Pager page={page} hasNext={hasNext} endMessage="No hay más productos." />
      <Status error={error} />
    </>
  );
}
