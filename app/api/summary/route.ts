import { getSql, migrate } from "@/lib/db";
import { jsonNoStore, errorResponse, normalizeNumericFields } from "@/lib/api";
import { computeSummary, effectiveGoalKwh } from "@/lib/calc";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const PERIOD_NUMERIC_FIELDS = [
  "initial_kwh",
  "goal_kwh",
  "goal_kwh_per_day",
  "tariff_rate",
  "flag_surcharge_rate",
  "fixed_fees_reais",
] as const;
const READING_NUMERIC_FIELDS = ["kwh_reading"] as const;

export async function GET() {
  try {
    await migrate();
    const sql = getSql();

    const periods = await sql`
      SELECT id, start_date::text AS start_date, end_date::text AS end_date, initial_kwh, goal_kwh,
             goal_kwh_per_day, tariff_rate, tariff_flag, flag_surcharge_rate, fixed_fees_reais,
             bandeira_confirmed_month, created_at
      FROM periods
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const period = periods[0] ?? null;

    if (!period) {
      return jsonNoStore({ period: null, readings: [], lastNote: null, summary: null, comparison: null });
    }

    const readings = await sql`
      SELECT id, period_id, to_char(reading_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS reading_at, kwh_reading
      FROM readings
      WHERE period_id = ${period.id}
      ORDER BY reading_at ASC
    `;

    const notes = await sql`
      SELECT id, period_id, date::text AS date, text, created_at
      FROM notes
      WHERE period_id = ${period.id}
      ORDER BY date DESC, created_at DESC
      LIMIT 1
    `;

    const periodForCalc = {
      id: period.id,
      start_date: period.start_date,
      end_date: period.end_date,
      initial_kwh: Number(period.initial_kwh),
      goal_kwh: period.goal_kwh === null ? null : Number(period.goal_kwh),
      goal_kwh_per_day: period.goal_kwh_per_day === null ? null : Number(period.goal_kwh_per_day),
      tariff_rate: period.tariff_rate === null ? null : Number(period.tariff_rate),
      tariff_flag: period.tariff_flag ?? null,
      flag_surcharge_rate: period.flag_surcharge_rate === null ? null : Number(period.flag_surcharge_rate),
      fixed_fees_reais: period.fixed_fees_reais === null ? null : Number(period.fixed_fees_reais),
    };
    const summary = computeSummary(
      periodForCalc,
      readings.map((r: any) => ({
        id: r.id,
        period_id: r.period_id,
        reading_at: r.reading_at,
        kwh_reading: Number(r.kwh_reading),
      }))
    );

    // Comparison vs. the period right before this one — gives context for
    // whether the current pace is actually high, or just "high vs. an
    // arbitrary goal". Compares daily AVERAGE (not the raw total), since
    // periods run different lengths and the current one is still
    // in-progress, so only a per-day rate is fair to put side by side.
    let comparison: { previousDailyAverageKwh: number; diffPct: number } | null = null;
    const prevPeriods = await sql`
      SELECT id, start_date::text AS start_date, end_date::text AS end_date, initial_kwh
      FROM periods
      WHERE created_at < ${period.created_at}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    if (prevPeriods[0] && summary.dailyAverageKwh != null) {
      const prevReadings = await sql`
        SELECT id, period_id, to_char(reading_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS reading_at, kwh_reading
        FROM readings
        WHERE period_id = ${prevPeriods[0].id}
        ORDER BY reading_at ASC
      `;
      const prevSummary = computeSummary(
        {
          id: prevPeriods[0].id,
          start_date: prevPeriods[0].start_date,
          end_date: prevPeriods[0].end_date,
          initial_kwh: Number(prevPeriods[0].initial_kwh),
          goal_kwh: null,
          goal_kwh_per_day: null,
          tariff_rate: null,
          tariff_flag: null,
          flag_surcharge_rate: null,
          fixed_fees_reais: null,
        },
        prevReadings.map((r: any) => ({
          id: r.id,
          period_id: r.period_id,
          reading_at: r.reading_at,
          kwh_reading: Number(r.kwh_reading),
        }))
      );
      if (prevSummary.dailyAverageKwh != null && prevSummary.dailyAverageKwh > 0) {
        comparison = {
          previousDailyAverageKwh: prevSummary.dailyAverageKwh,
          diffPct: ((summary.dailyAverageKwh - prevSummary.dailyAverageKwh) / prevSummary.dailyAverageKwh) * 100,
        };
      }
    }

    return jsonNoStore({
      period: {
        ...normalizeNumericFields(period, PERIOD_NUMERIC_FIELDS),
        goal_kwh: effectiveGoalKwh(periodForCalc),
        bandeira_confirmed_month: period.bandeira_confirmed_month ?? null,
      },
      readings: readings.map((r: any) => normalizeNumericFields(r, READING_NUMERIC_FIELDS)),
      lastNote: notes[0] ?? null,
      summary,
      comparison,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
