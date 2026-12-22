import { getSql, migrate } from "@/lib/db";
import { errorResponse } from "@/lib/api";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

/**
 * Exports a period's readings as CSV, using the same column names the
 * import flow (lib/csv.ts) expects — "Data", "Hora", "Leitura_kWh" — so a
 * file exported here can be re-imported unchanged (e.g. after editing it,
 * or moving data between periods). Dates/times are rendered in
 * America/Recife, the app's one user's timezone — the DB stores a real
 * instant (timestamptz), so without a fixed timezone here the server's own
 * clock (not necessarily Recife) would decide the calendar day, which can
 * silently shift a reading taken late at night to the next or previous day.
 */
export async function GET(req: Request) {
  try {
    await migrate();
    const { searchParams } = new URL(req.url);
    const periodId = searchParams.get("period_id");
    if (!periodId) {
      return errorResponse(new Error("period_id é obrigatório."), 400);
    }

    const sql = getSql();
    const periodRows = await sql`SELECT id, start_date::text AS start_date, end_date::text AS end_date FROM periods WHERE id = ${periodId}`;
    if (periodRows.length === 0) {
      return errorResponse(new Error("Período não encontrado."), 404);
    }

    const readings = await sql`
      SELECT reading_at, kwh_reading
      FROM readings
      WHERE period_id = ${periodId}
      ORDER BY reading_at ASC
    `;

    const dateFmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Recife",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const timeFmt = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Recife",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

    const lines = ["Data,Hora,Leitura_kWh"];
    for (const r of readings as any[]) {
      const d = new Date(r.reading_at);
      const [y, m, day] = dateFmt.format(d).split("-"); // en-CA gives YYYY-MM-DD
      lines.push(`${day}/${m}/${y},${timeFmt.format(d)},${Number(r.kwh_reading)}`);
    }
    const csv = lines.join("\r\n") + "\r\n";

    const range = `${periodRows[0].start_date}_a_${periodRows[0].end_date}`;
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="wattly-leituras-${range}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
