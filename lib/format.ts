// Centralized number/date formatting (pt-BR) for every screen. Before this
// file existed, each page/component kept its own copy of these — small
// differences crept in (e.g. the dashboard's date/time omitted the year
// while the "all readings" modal included it; a delta's sign was built by
// hard-coding a "+" instead of letting the number supply its own, which
// produced "+-3,2 kWh" for a downward correction). One shared definition
// means a change here applies everywhere at once instead of drifting.

/** kWh amount, no unit suffix (callers write " kWh" themselves) — "—" for null/NaN. */
export function fmtKwh(v: number | null | undefined, decimals = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** A kWh delta/variation, with the sign always shown: "+1,2" / "-1,2" / "0,0". */
export function fmtKwhDelta(v: number, decimals = 1): string {
  return `${v > 0 ? "+" : ""}${fmtKwh(v, decimals)}`;
}

/** Full currency string (e.g. "R$ 97,03") — "—" for null/NaN. */
export function fmtBRL(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** dd/mm/yy — compact date used on cards, tables and badges across the app. */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

/**
 * dd/mm/yy às HH:mm. Always includes the year (a period can run from one
 * year into the next, e.g. Dec–Jan) so a reading's date is never ambiguous.
 */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const timePart = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${datePart} às ${timePart}`;
}
