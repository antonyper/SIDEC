"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { errorMessage } from "@/lib/flow-format";
import { descargarGuiaPdf } from "@/lib/guias";
import { descargarLiquidacionPdf } from "@/lib/liquidaciones";
import { Status } from "./Feedback";

const PdfContext = createContext({
  error: "",
  pending: false,
  download: () => {},
});

export function RecordPdf({ children, id, guideNumber }: {
  children: ReactNode;
  id: number;
  guideNumber?: string;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function download() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      if (guideNumber === undefined) await descargarLiquidacionPdf(id);
      else await descargarGuiaPdf(id, guideNumber);
    } catch (error) {
      setError(errorMessage(error, "No se pudo generar el PDF."));
    } finally {
      setPending(false);
    }
  }

  return <PdfContext.Provider value={{ error, pending, download }}>{children}</PdfContext.Provider>;
}

export function RecordPdfButton() {
  const { pending, download } = useContext(PdfContext);
  return <button className="button button-secondary" type="button" disabled={pending} onClick={download}>Descargar PDF</button>;
}

export function RecordPdfStatus() {
  const { error } = useContext(PdfContext);
  return <Status error={error} />;
}
