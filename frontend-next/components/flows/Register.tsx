import Link from "next/link";
import { recordId } from "@/lib/flow-format";

export function paginate<T>(rows: T[], requestedPage: number, size = 20) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pages, requestedPage || 1);
  return { rows: rows.slice((page - 1) * size, page * size), page, hasNext: page < pages, total: rows.length };
}

export type RegisterSearchParams = Record<string, string | string[] | undefined>;

function first(value: RegisterSearchParams[string]) {
  return Array.isArray(value) ? value[0] : value;
}

export function registerQuery(params: RegisterSearchParams) {
  return {
    q: (first(params.q) ?? "").trim().slice(0, 80),
    status: first(params.estado) ?? "",
    requestedPage: recordId(first(params.page)),
  };
}

export function SearchForm({ id, className, q, label = "Buscar por código o nombre",
  submitLabel = "Buscar", status, options }: {
  id: string;
  className: string;
  q: string;
  label?: string;
  submitLabel?: string;
  status?: string;
  options?: readonly (readonly [string, string])[];
}) {
  return (
    <form key={`${q}:${status}`} className={className} method="get" noValidate>
      <div>
        <label htmlFor={`${id}-query`}>{label}</label>
        <input id={`${id}-query`} name="q" type="text" autoComplete="off" maxLength={80} defaultValue={q} />
      </div>
      {options && <div>
        <label htmlFor={`${id}-status`}>Estado</label>
        <select id={`${id}-status`} name="estado" defaultValue={status}>
          <option value="">Todos los estados</option>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </div>}
      <button className="button agency-filter-action" type="submit">{submitLabel}</button>
    </form>
  );
}

export function RegisterMeta({ label, total, page }: { label: string; total: number | string; page: number }) {
  return (
    <div className="agency-register-meta">
      <div><p>{label}</p><p>{total}</p></div>
      <div><p>Página</p><p>{page}</p></div>
    </div>
  );
}

export function RegisterPager({ page, hasNext, searchParams, showPage = false }: {
  page: number;
  hasNext: boolean;
  searchParams: RegisterSearchParams;
  showPage?: boolean;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) query.append(key, item);
    }
  }

  function href(nextPage: number) {
    const params = new URLSearchParams(query);
    params.set("page", String(nextPage));
    return `?${params}`;
  }

  return (
    <div className="agency-pager" role="navigation" aria-label="Paginación">
      {page > 1
        ? <Link className="button button-secondary" href={href(page - 1)} rel="prev" scroll={false}>Página anterior</Link>
        : <button className="button button-secondary" type="button" disabled>Página anterior</button>}
      {showPage && <span>{page}</span>}
      {hasNext
        ? <Link className="button button-secondary" href={href(page + 1)} rel="next" scroll={false}>Página siguiente</Link>
        : <button className="button button-secondary" type="button" disabled>Página siguiente</button>}
    </div>
  );
}

export function RegisterTable({ label, className, columns, rows, numericColumns }: {
  label: string;
  className: string;
  columns: string[];
  rows: { href: string; cells: (string | number)[] }[];
  numericColumns?: number[];
}) {
  return (
    <table className={`agency-table ${className}`} aria-label={label}>
      <thead><tr>{[...columns, "Detalles"].map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ href, cells }) => (
          <tr key={href}>
            {cells.map((value, index) => (
              <td key={columns[index]} data-label={index >= 2 ? columns[index] : undefined}
                className={["agency-code", "agency-name"][index] ??
                  (numericColumns?.includes(index) || columns[index] === "Precio" || columns[index] === "En stock" ? "product-price" :
                    className === "product-table" && columns[index] === "Estado" ? "agency-status" : undefined)}>
                {value}
              </td>
            ))}
            <td><Link className="agency-open" href={href}>Abrir</Link></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
