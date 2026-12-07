"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Status } from "./Feedback";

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
      <nav className="agency-pager" aria-label="Paginación">
        {page > 1
          ? <Link className="button button-secondary" href={href(page - 1)} rel="prev" scroll={false} onClick={() => setMessageQuery(undefined)}>Página anterior</Link>
          : <button className="button button-secondary" type="button" disabled={showPage || !endMessage}
              onClick={() => setMessageQuery(undefined)}>Página anterior</button>}
        {showPage && <p>{page}</p>}
        {hasNext
          ? <Link className="button button-secondary" href={href(page + 1)} rel="next" scroll={false} onClick={() => setMessageQuery(undefined)}>Página siguiente</Link>
          : <button className="button button-secondary" type="button" disabled={!endMessage}
              onClick={() => setMessageQuery(currentQuery)}>Página siguiente</button>}
      </nav>
      {messageQuery === currentQuery && <Status error={endMessage} />}
    </>
  );
}
