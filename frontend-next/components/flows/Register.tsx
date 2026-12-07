import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Status } from "./Feedback";
import { recordId } from "@/lib/flow-format";

export function paginate<T>(rows: T[], requestedPage: number, size = 20) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pages, requestedPage || 1);
  return { rows: rows.slice((page - 1) * size, page * size), page, hasNext: page < pages, total: rows.length };
}

export function useRegisterQuery() {
  const params = useSearchParams();
  return {
    q: (params.get("q") ?? "").trim().slice(0, 80),
    status: params.get("estado") ?? "",
    requestedPage: recordId(params.get("page")),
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
  const pathname = usePathname();
  const router = useRouter();

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    const text = String(fields.get("query") ?? "").trim();
    const state = String(fields.get("status") ?? "");
    if (text) query.set("q", text);
    if (state) query.set("estado", state);
    router.push(query.size ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  return (
    <form key={`${q}:${status}`} className={className} onSubmit={search} noValidate>
      <div>
        <label htmlFor={`${id}-query`}>{label}</label>
        <input id={`${id}-query`} name="query" type="text" autoComplete="off" maxLength={80} defaultValue={q} />
      </div>
      {options && <div>
        <label htmlFor={`${id}-status`}>Estado</label>
        <select id={`${id}-status`} name="status" defaultValue={status}>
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

export function Pager({ page, hasNext, showPage = false, endMessage }: {
  page: number;
  hasNext: boolean;
  showPage?: boolean;
  endMessage?: string;
}) {
  const query = useSearchParams();
  const [messageQuery, setMessageQuery] = useState<string>();
  const currentQuery = query.toString();
  function href(nextPage: number) {
    const params = new URLSearchParams(query);
    params.set("page", String(nextPage));
    return `?${params}`;
  }
  return (
    <>
      <div className="agency-pager" role="navigation" aria-label="Paginación">
        {page > 1
          ? <Link className="button button-secondary" href={href(page - 1)} rel="prev" scroll={false} onClick={() => setMessageQuery(undefined)}>Página anterior</Link>
          : <button className="button button-secondary" type="button" disabled={showPage || !endMessage}
              onClick={() => setMessageQuery(undefined)}>Página anterior</button>}
        {showPage && <p>{page}</p>}
        {hasNext
          ? <Link className="button button-secondary" href={href(page + 1)} rel="next" scroll={false} onClick={() => setMessageQuery(undefined)}>Página siguiente</Link>
          : <button className="button button-secondary" type="button" disabled={!endMessage}
              onClick={() => setMessageQuery(currentQuery)}>Página siguiente</button>}
      </div>
      {messageQuery === currentQuery && <Status error={endMessage} />}
    </>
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
