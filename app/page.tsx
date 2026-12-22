"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import EvolutionChart from "@/components/EvolutionChart";
import DailyConsumptionChart from "@/components/DailyConsumptionChart";
import ReadingForm from "@/components/ReadingForm";
import RhythmGauge from "@/components/RhythmGauge";
import AllReadingsModal from "@/components/AllReadingsModal";
import { AlertIcon, ChevronIcon, ConsumptionIcon, ForecastIcon } from "@/components/icons";
import { DATA_CHANGED_EVENT } from "@/lib/events";
import { FLAG_LABELS, type TariffFlag } from "@/lib/tariffFlags";

type Period = {
  id: number;
  start_date: string;
  end_date: string;
  initial_kwh: number;
  goal_kwh: number | null;
  goal_kwh_per_day: number | null;
  tariff_rate: number | null;
  tariff_flag: TariffFlag | null;
  flag_surcharge_rate: number | null;
  fixed_fees_reais: number | null;
  bandeira_confirmed_month: string | null;
};
type Comparison = { previousDailyAverageKwh: number; diffPct: number } | null;
type Reading = { id: number; reading_at: string; kwh_reading: number };
type Note = { id: number; date: string; text: string };
type Summary = {
  hasReadings: boolean;
  accumulatedKwh: number;
  todayVariationKwh: number | null;
  dailyAverageKwh: number | null;
  weeklyAverageKwh: number | null;
  daysElapsed: number;
  daysRemaining: number;
  totalDays: number;
  forecastFinalKwh: number | null;
  forecastRemainingKwh: number | null;
  status: "sem_dados" | "dentro_do_esperado" | "acima_da_media" | "acima_da_meta";
  lastReadingAt: string | null;
  goalExceededNow: boolean;
  bestDay: { date: string; consumption: number } | null;
  worstDay: { date: string; consumption: number } | null;
  dailyBreakdown: { date: string; consumption: number }[];
  alertLevel: "none" | "warning" | "danger";
  alertMessage: string | null;
  currentCostReais: number | null;
  forecastCostReais: number | null;
};

function fmtKwh(v: number | null | undefined, decimals = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtBRL(v: number | null | undefined) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

function fmtDateTime(iso: string) {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const timePart = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${datePart} às ${timePart}`;
}

const statusLabels: Record<Summary["status"], { label: string; className: string }> = {
  sem_dados: { label: "Sem dados ainda", className: "status-ok" },
  dentro_do_esperado: { label: "Dentro do esperado", className: "status-ok" },
  acima_da_media: { label: "Acima da média", className: "status-warn" },
  acima_da_meta: { label: "Acima da meta", className: "status-alert" },
};

function ReadingsTable({
  readings,
  onEdit,
  onShowAll,
}: {
  readings: Reading[];
  onEdit: (r: Reading) => void;
  onShowAll: () => void;
}) {
  const sorted = [...readings].sort((a, b) => (a.reading_at < b.reading_at ? -1 : 1));
  const enriched = sorted.map((r, i) => ({
    ...r,
    delta: i > 0 ? r.kwh_reading - sorted[i - 1].kwh_reading : null,
  }));
  const lastFive = enriched.slice(-5).reverse();

  if (lastFive.length === 0) {
    return <p style={{ fontSize: 13, color: "var(--color-text-muted)" }}>Nenhuma leitura ainda.</p>;
  }

  return (
    <>
      <table className="readings-table">
        <thead>
          <tr>
            <th>Data / hora</th>
            <th>Leitura</th>
            <th>Variação</th>
            <th aria-hidden="true"></th>
          </tr>
        </thead>
        <tbody>
          {lastFive.map((r) => (
            <tr key={r.id} className="readings-table-row" onClick={() => onEdit(r)}>
              <td>{fmtDateTime(r.reading_at)}</td>
              <td>{fmtKwh(r.kwh_reading, 1)} kWh</td>
              <td>{r.delta !== null ? `+${fmtKwh(r.delta, 1)} kWh` : "—"}</td>
              <td className="readings-table-chevron">
                <ChevronIcon size={16} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: 11, color: "var(--color-text-muted)", marginTop: 8 }}>
        Toque em uma leitura para editar ou excluir.
        {readings.length > 5 && (
          <>
            {" · "}
            <button
              type="button"
              onClick={onShowAll}
              style={{
                background: "none",
                border: "none",
                padding: 0,
                margin: 0,
                font: "inherit",
                fontSize: 11,
                color: "var(--color-text-muted)",
                textDecoration: "underline",
                cursor: "pointer",
              }}
            >
              ver leituras mais antigas
            </button>
          </>
        )}
      </p>
    </>
  );
}

export default function DashboardPage() {
  const [period, setPeriod] = useState<Period | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [lastNote, setLastNote] = useState<Note | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [comparison, setComparison] = useState<Comparison>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingReading, setEditingReading] = useState<Reading | null>(null);
  const [showAllReadings, setShowAllReadings] = useState(false);
  const [evolutionView, setEvolutionView] = useState<"chart" | "daily" | "table">("daily");
  const [confirmingFlag, setConfirmingFlag] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/summary", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao carregar dados.");
      setPeriod(data.period);
      setReadings(data.readings ?? []);
      setLastNote(data.lastNote ?? null);
      setSummary(data.summary);
      setComparison(data.comparison ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Current calendar month in America/Recife, "YYYY-MM" — matches the format
  // the server stamps onto bandeira_confirmed_month, so the two compare as
  // plain strings with no date parsing on this side.
  function currentMonthKeyRecife(): string {
    return new Date().toLocaleDateString("en-CA", { timeZone: "America/Recife", year: "numeric", month: "2-digit" }).slice(0, 7);
  }

  async function confirmBandeira(flag: Period["tariff_flag"]) {
    if (!period) return;
    setConfirmingFlag(true);
    try {
      const res = await fetch("/api/period", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: period.id,
          start_date: period.start_date,
          end_date: period.end_date,
          initial_kwh: period.initial_kwh,
          goal_kwh_per_day: period.goal_kwh_per_day,
          tariff_rate: period.tariff_rate,
          tariff_flag: flag,
          flag_surcharge_rate: period.flag_surcharge_rate,
          fixed_fees_reais: period.fixed_fees_reais,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Erro ao confirmar bandeira.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido.");
    } finally {
      setConfirmingFlag(false);
    }
  }

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    window.addEventListener(DATA_CHANGED_EVENT, load);
    return () => window.removeEventListener(DATA_CHANGED_EVENT, load);
  }, [load]);

  if (loading) {
    return (
      <div className="empty-state" role="status">
        Carregando...
      </div>
    );
  }

  if (error) {
    return (
      <div className="card">
        <p className="card-label">Erro</p>
        <p className="error-text">{error}</p>
        <button className="btn btn-secondary" style={{ marginTop: 12 }} onClick={load}>
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!period) {
    return (
      <div className="empty-state">
        <p style={{ fontSize: 16, color: "var(--color-text)", fontWeight: 600, marginBottom: 8 }}>
          Nenhum período configurado ainda
        </p>
        <p style={{ marginBottom: 20 }}>
          Defina a data de início, fim e a leitura inicial do medidor para começar a acompanhar seu
          consumo.
        </p>
        <Link href="/configuracoes" className="btn btn-primary" style={{ display: "inline-block" }}>
          Configurar período
        </Link>
      </div>
    );
  }

  const s = summary!;
  const statusInfo = statusLabels[s.status];

  return (
    <>
      {s.alertLevel !== "none" && s.alertMessage && (
        <div
          className={`card ${s.alertLevel === "danger" ? "status-alert" : "status-warn"}`}
          style={{
            padding: "14px 16px",
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            boxShadow: "none",
          }}
        >
          <AlertIcon
            size={20}
            style={{ flexShrink: 0, marginTop: 1, color: s.alertLevel === "danger" ? "var(--color-alert-dark)" : "var(--color-accent-dark)" }}
          />
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600 }}>{s.alertMessage}</p>
        </div>
      )}

      {period.tariff_flag && period.bandeira_confirmed_month !== currentMonthKeyRecife() && (
        <div className="card status-warn" style={{ padding: "14px 16px", boxShadow: "none" }}>
          <p style={{ margin: 0, fontSize: 13.5, fontWeight: 600 }}>
            Confirme a bandeira tarifária deste mês: ainda está em {FLAG_LABELS[period.tariff_flag]}?
          </p>
          <p style={{ margin: "4px 0 10px", fontSize: 12, color: "var(--color-text-muted)" }}>
            A ANEEL pode mudar a bandeira todo mês — isso afeta o custo estimado do período inteiro.{" "}
            <a
              href="https://www.gov.br/aneel/pt-br/assuntos/noticias"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "inherit", textDecoration: "underline" }}
            >
              Ver anúncios da ANEEL
            </a>
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: "1 1 auto" }}
              disabled={confirmingFlag}
              onClick={() => confirmBandeira(period.tariff_flag)}
            >
              {confirmingFlag ? "Confirmando..." : `Ainda é ${FLAG_LABELS[period.tariff_flag].split(" ")[0]}`}
            </button>
            <Link href="/configuracoes" className="btn btn-primary" style={{ flex: "1 1 auto", textAlign: "center" }}>
              Mudou, editar
            </Link>
          </div>
        </div>
      )}

      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <p className="period-range">
            {fmtDate(period.start_date)} — {fmtDate(period.end_date)}
          </p>
          <Link href="/configuracoes" className="link-btn">
            Editar
          </Link>
        </div>

        <p className="card-label" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6 }}>
          <ConsumptionIcon size={14} />
          Consumo atual
        </p>
        <p className="meter-value">
          {fmtKwh(s.accumulatedKwh)}
          <span className="meter-unit">kWh</span>
        </p>
        {s.currentCostReais != null && (
          <p style={{ fontSize: 14, fontWeight: 600, color: "var(--color-secondary)", margin: "2px 0 0" }}>
            ≈ {fmtBRL(s.currentCostReais)}{" "}
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-muted)" }}>
              (só energia, sem taxas fixas)
            </span>
          </p>
        )}
        {s.todayVariationKwh !== null && (
          <span className="variation-up">↑ {fmtKwh(s.todayVariationKwh)} kWh desde a última leitura</span>
        )}
        {s.lastReadingAt && (
          <p style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 6 }}>
            Última leitura: {fmtDateTime(s.lastReadingAt)}
          </p>
        )}

        {!s.hasReadings && (
          <p style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: 6 }}>
            Registre a primeira leitura para começar a ver a evolução.
          </p>
        )}
      </div>

      {s.hasReadings && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <p className="card-label" style={{ margin: 0 }}>
              Evolução
            </p>
            <div className="platform-tabs" style={{ margin: 0, width: "auto" }}>
              <button
                type="button"
                className={`platform-tab${evolutionView === "chart" ? " active" : ""}`}
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => setEvolutionView("chart")}
              >
                Gráfico
              </button>
              <button
                type="button"
                className={`platform-tab${evolutionView === "daily" ? " active" : ""}`}
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => setEvolutionView("daily")}
              >
                Por dia
              </button>
              <button
                type="button"
                className={`platform-tab${evolutionView === "table" ? " active" : ""}`}
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={() => setEvolutionView("table")}
              >
                Tabela
              </button>
            </div>
          </div>

          {evolutionView === "chart" ? (
            <EvolutionChart
              startDate={period.start_date}
              endDate={period.end_date}
              initialKwh={period.initial_kwh}
              readings={readings}
              forecastFinalKwh={s.forecastFinalKwh}
              goalKwh={period.goal_kwh}
            />
          ) : evolutionView === "daily" ? (
            <>
              <DailyConsumptionChart
                days={s.dailyBreakdown}
                referenceKwh={period.goal_kwh != null ? period.goal_kwh / s.totalDays : s.dailyAverageKwh}
                referenceLabel={period.goal_kwh != null ? "ritmo diário da meta" : "sua média do período"}
              />
              <div style={{ display: "flex", gap: 14, marginTop: 6, fontSize: 11.5, color: "var(--color-text-muted)" }}>
                <span>
                  <span style={{ color: "var(--color-primary)" }}>■</span> Dentro do ritmo
                </span>
                <span>
                  <span style={{ color: "var(--color-alert)" }}>■</span> Acima do ritmo
                </span>
                <span>
                  <span style={{ color: "var(--color-text-muted)" }}>┄</span>{" "}
                  {period.goal_kwh != null ? "meta / dia" : "média / dia"}
                </span>
              </div>
            </>
          ) : (
            <ReadingsTable readings={readings} onEdit={setEditingReading} onShowAll={() => setShowAllReadings(true)} />
          )}
        </div>
      )}

      {s.hasReadings && s.worstDay && (
        <div className="card" style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>💡</span>
          <p style={{ margin: 0, fontSize: 13.5 }}>
            <strong>Insight do período:</strong> seu maior consumo aconteceu em {fmtDate(s.worstDay.date)}, com{" "}
            {fmtKwh(s.worstDay.consumption)} kWh.
          </p>
        </div>
      )}

      {s.hasReadings && (
        <div className="card">
          <p className="card-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <ForecastIcon size={14} />
            Previsão
          </p>
          <p className="meter-value">
            {fmtKwh(s.forecastFinalKwh)}
            <span className="meter-unit">kWh</span>
          </p>
          {s.forecastCostReais != null && (
            <p style={{ fontSize: 14, fontWeight: 600, color: "var(--color-secondary)", margin: "2px 0 0" }}>
              ≈ {fmtBRL(s.forecastCostReais)}{" "}
              <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-muted)" }}>
                (conta estimada)
              </span>
            </p>
          )}
          <div className="grid-2" style={{ marginTop: 10 }}>
            <div className="stat-block">
              <span className="stat-block-label">Média diária</span>
              <span className="meter-value-md">{fmtKwh(s.dailyAverageKwh, 2)} kWh</span>
            </div>
            <div className="stat-block">
              <span className="stat-block-label">Restante</span>
              <span className="meter-value-md">{s.daysRemaining} dias</span>
            </div>
          </div>

          {comparison != null && (
            <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: "8px 0 0" }}>
              <span style={{ fontWeight: 700, color: comparison.diffPct > 0 ? "var(--color-alert-dark)" : "var(--color-primary-dark)" }}>
                {comparison.diffPct > 0 ? "↑" : "↓"} {Math.abs(Math.round(comparison.diffPct))}%
              </span>{" "}
              vs. a média diária do período anterior ({fmtKwh(comparison.previousDailyAverageKwh, 2)} kWh)
            </p>
          )}

          {period.goal_kwh != null && (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, background: "var(--color-bg)", borderRadius: "var(--radius-md)", padding: "10px 14px" }}>
              <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                Meta: {fmtKwh(period.goal_kwh)} kWh
              </span>
              {s.forecastFinalKwh != null && (
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: s.forecastFinalKwh > period.goal_kwh ? "var(--color-alert-dark)" : "var(--color-primary-dark)",
                  }}
                >
                  {s.forecastFinalKwh > period.goal_kwh ? "+" : ""}
                  {fmtKwh(s.forecastFinalKwh - period.goal_kwh)} kWh{" "}
                  {s.forecastFinalKwh > period.goal_kwh ? "acima da meta" : "abaixo da meta"}
                </span>
              )}
            </div>
          )}

          <span className={`status-pill ${statusInfo.className}`} style={{ marginTop: 12 }}>
            <span className="status-dot" />
            {statusInfo.label}
          </span>
        </div>
      )}

      {s.hasReadings && s.dailyAverageKwh != null && (
        <div className="card">
          <p className="card-label" style={{ marginBottom: 4 }}>Ritmo de consumo</p>
          <RhythmGauge
            dailyAverageKwh={s.dailyAverageKwh}
            expectedDailyKwh={period.goal_kwh != null ? period.goal_kwh / s.totalDays : null}
          />

          {s.weeklyAverageKwh != null && (
            <div style={{ marginTop: 14, textAlign: "center" }}>
              <span className="stat-block-label">Média semanal</span>
              <p className="meter-value-md" style={{ marginTop: 2 }}>
                {fmtKwh(s.weeklyAverageKwh)} <span style={{ fontSize: 13, fontWeight: 500, color: "var(--color-text-muted)" }}>kWh/semana</span>
              </p>
            </div>
          )}

          {(s.bestDay || s.worstDay) && (
            <div className="grid-2" style={{ marginTop: 14 }}>
              {s.bestDay && (
                <div className="stat-block">
                  <span className="stat-block-label">Melhor dia</span>
                  <span className="meter-value-md" style={{ fontSize: 16 }}>
                    {fmtKwh(s.bestDay.consumption)} kWh
                  </span>
                  <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{fmtDate(s.bestDay.date)}</span>
                </div>
              )}
              {s.worstDay && (
                <div className="stat-block">
                  <span className="stat-block-label">Pior dia</span>
                  <span className="meter-value-md" style={{ fontSize: 16 }}>
                    {fmtKwh(s.worstDay.consumption)} kWh
                  </span>
                  <span style={{ fontSize: 12, color: "var(--color-text-muted)" }}>{fmtDate(s.worstDay.date)}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {lastNote && (
        <div className="card">
          <p className="card-label">Última anotação</p>
          <div className="note-box">
            <p className="note-date">{fmtDate(lastNote.date)}</p>
            <p style={{ margin: 0 }}>{lastNote.text}</p>
          </div>
        </div>
      )}

      <button className="btn btn-primary" onClick={() => setShowForm(true)}>
        Registrar leitura
      </button>

      {showForm && (
        <ReadingForm
          periodId={period.id}
          lastKwh={s.hasReadings ? Number(period.initial_kwh) + s.accumulatedKwh : null}
          onClose={() => setShowForm(false)}
          onSaved={load}
        />
      )}

      {editingReading && (
        <ReadingForm
          periodId={period.id}
          lastKwh={s.hasReadings ? Number(period.initial_kwh) + s.accumulatedKwh : null}
          editingReading={editingReading}
          onClose={() => setEditingReading(null)}
          onSaved={load}
        />
      )}

      {showAllReadings && (
        <AllReadingsModal
          readings={readings}
          onEdit={setEditingReading}
          onClose={() => setShowAllReadings(false)}
        />
      )}
    </>
  );
}
