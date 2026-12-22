"use client";

import { ChevronIcon } from "@/components/icons";
import { fmtKwh, fmtKwhDelta, fmtDateTime } from "@/lib/format";

type Reading = { id: number; reading_at: string; kwh_reading: number };

export default function AllReadingsModal({
  readings,
  onEdit,
  onClose,
}: {
  readings: Reading[];
  onEdit: (r: Reading) => void;
  onClose: () => void;
}) {
  const sorted = [...readings].sort((a, b) => (a.reading_at < b.reading_at ? -1 : 1));
  const enriched = sorted.map((r, i) => ({
    ...r,
    delta: i > 0 ? r.kwh_reading - sorted[i - 1].kwh_reading : null,
  }));
  const reversed = [...enriched].reverse();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <h2 className="section-title" style={{ marginBottom: 4 }}>
          Todas as leituras
        </h2>
        <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0, marginBottom: 12 }}>
          {reversed.length} leituras neste período. Toque em uma para editar ou excluir.
        </p>

        <div style={{ maxHeight: "55vh", overflowY: "auto" }}>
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
              {reversed.map((r) => (
                <tr
                  key={r.id}
                  className="readings-table-row"
                  onClick={() => {
                    onEdit(r);
                    onClose();
                  }}
                >
                  <td>{fmtDateTime(r.reading_at)}</td>
                  <td>{fmtKwh(r.kwh_reading)} kWh</td>
                  <td>{r.delta !== null ? `${fmtKwhDelta(r.delta)} kWh` : "—"}</td>
                  <td className="readings-table-chevron">
                    <ChevronIcon size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button className="btn btn-secondary" style={{ marginTop: 16 }} onClick={onClose}>
          Fechar
        </button>
      </div>
    </div>
  );
}
