const pen = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });

export function money(value: string | number) {
  return pen.format(Number(value));
}

export const isoDate = (value?: string | null) => value?.slice(0, 10) || "—";
export const decimal = (value: string) => Number(value.replace(",", "."));
export const decimalAmount = /^\d{1,8}(?:[.,]\d{1,2})?$/;
export const todayInLima = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Lima" }).format(new Date());

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function recordId(value?: string | null) {
  if (!value || !/^\d+$/.test(value)) return 0;
  const id = Number(value);
  return id > 0 && id <= 2_147_483_647 ? id : 0;
}

export function matchesQuery(query: string, ...values: (string | null | undefined)[]) {
  const needle = query.trim().toLocaleLowerCase("es-PE");
  return !needle || values.some((value) => value?.toLocaleLowerCase("es-PE").includes(needle));
}

export function newestFirst(a: { fecha: string; id: number }, b: { fecha: string; id: number }) {
  return b.fecha.localeCompare(a.fecha) || b.id - a.id;
}

export function errorMessage(error: unknown, fallback = "No se pudo cargar el registro.") {
  return error instanceof Error && error.name !== "TypeError" ? error.message : fallback;
}
