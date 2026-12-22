"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { SettingsIcon } from "@/components/icons";

type Item = { id: number; label: string; valor: string };

let nextItemId = 1;
function newItem(): Item {
  return { id: nextItemId++, label: "", valor: "" };
}

function parseNum(s: string): number {
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function fmtReais(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function CalibrarPage() {
  return (
    <Suspense fallback={<div className="empty-state" role="status">Carregando...</div>}>
      <CalibrarInner />
    </Suspense>
  );
}

function CalibrarInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const periodIdParam = searchParams.get("period");
  const backHref = periodIdParam ? `/configuracoes?period=${periodIdParam}` : "/configuracoes";

  const [kwh, setKwh] = useState("");
  const [tusd, setTusd] = useState("");
  const [te, setTe] = useState("");
  const [flagReais, setFlagReais] = useState("");
  const [items, setItems] = useState<Item[]>([newItem()]);
  const [error, setError] = useState<string | null>(null);

  const energiaTotal = parseNum(tusd) + parseNum(te);
  const outrosTotal = items.reduce((sum, it) => sum + parseNum(it.valor), 0);

  function updateItem(id: number, patch: Partial<Item>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function addItem() {
    setItems((prev) => [...prev, newItem()]);
  }

  function removeItem(id: number) {
    setItems((prev) => (prev.length > 1 ? prev.filter((it) => it.id !== id) : prev));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const kwhNum = Number(kwh);
    if (!kwhNum || kwhNum <= 0) {
      setError("Informe o consumo do boleto em kWh.");
      return;
    }
    setError(null);

    const tariffRate = energiaTotal / kwhNum;
    const flag = parseNum(flagReais);
    const flagSurcharge = flag > 0 ? (flag / kwhNum) * 100 : null;

    const params = new URLSearchParams();
    if (periodIdParam) params.set("period", periodIdParam);
    params.set("calTariffRate", tariffRate.toFixed(8));
    if (flagSurcharge != null) params.set("calFlagSurcharge", flagSurcharge.toFixed(4));
    params.set("calFixedFees", outrosTotal.toFixed(2));

    router.push(`/configuracoes?${params.toString()}`);
  }

  return (
    <>
      <h1 className="section-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <SettingsIcon size={20} />
        Calibrar pela última fatura
      </h1>

      <p style={{ fontSize: 13, color: "var(--color-text-muted)", marginTop: -8, marginBottom: 16 }}>
        Preencha os valores separados, exatamente como aparecem no boleto — o app soma e calcula a
        tarifa, a bandeira e as taxas fixas sozinho. Nenhuma conta de cabeça.
      </p>

      <form onSubmit={handleSubmit}>
        <div className="card">
          <p className="card-label">Consumo do boleto</p>
          <div className="field">
            <label htmlFor="cal-kwh">Consumo (kWh)</label>
            <input
              id="cal-kwh"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 92"
              value={kwh}
              onChange={(e) => setKwh(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="card">
          <p className="card-label">Energia</p>
          <div className="field">
            <label htmlFor="cal-tusd">Valor de "Consumo-TUSD" (R$)</label>
            <input
              id="cal-tusd"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 48.51"
              value={tusd}
              onChange={(e) => setTusd(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 6 }}>
            <label htmlFor="cal-te">Valor de "Consumo-TE" (R$)</label>
            <input
              id="cal-te"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 48.52"
              value={te}
              onChange={(e) => setTe(e.target.value)}
            />
          </div>
          <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: 0 }}>
            Total de energia: <strong>R$ {fmtReais(energiaTotal)}</strong>
          </p>
        </div>

        <div className="card">
          <p className="card-label">Bandeira tarifária</p>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="cal-flag">Valor da linha "Acrés. Bandeira" (R$) — 0 se verde</label>
            <input
              id="cal-flag"
              type="number"
              inputMode="decimal"
              step="0.01"
              placeholder="Ex: 2.28"
              value={flagReais}
              onChange={(e) => setFlagReais(e.target.value)}
            />
          </div>
        </div>

        <div className="card">
          <p className="card-label">Outros itens do boleto</p>
          <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", marginTop: 0, marginBottom: 12 }}>
            Um item por linha do boleto — "Ilum. Púb. Municipal", "ICMS-CDE", créditos como "ITAIPU"
            (use valor negativo). Some quantos itens precisar; o total é somado abaixo sozinho.
          </p>
          {items.map((it, idx) => (
            <div key={it.id} style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 10 }}>
              <div className="field" style={{ flex: 2, marginBottom: 0 }}>
                {idx === 0 && <label htmlFor={`cal-item-label-${it.id}`}>Item (opcional)</label>}
                <input
                  id={`cal-item-label-${it.id}`}
                  type="text"
                  placeholder="Ex: Ilum. Púb. Municipal"
                  value={it.label}
                  onChange={(e) => updateItem(it.id, { label: e.target.value })}
                />
              </div>
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                {idx === 0 && <label htmlFor={`cal-item-valor-${it.id}`}>Valor (R$)</label>}
                <input
                  id={`cal-item-valor-${it.id}`}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  placeholder="Ex: 1.50"
                  value={it.valor}
                  onChange={(e) => updateItem(it.id, { valor: e.target.value })}
                />
              </div>
              <button
                type="button"
                className="link-btn"
                onClick={() => removeItem(it.id)}
                disabled={items.length === 1}
                aria-label="Remover item"
                style={{ marginBottom: 10, opacity: items.length === 1 ? 0.4 : 1 }}
              >
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="btn btn-secondary" onClick={addItem} style={{ marginBottom: 12 }}>
            + Adicionar item
          </button>
          <p style={{ fontSize: 12.5, color: "var(--color-text-muted)", margin: 0 }}>
            Soma de tudo mais: <strong>R$ {fmtReais(outrosTotal)}</strong>
          </p>
        </div>

        {error && <p className="error-text">{error}</p>}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button className="btn btn-primary" type="submit">
            Calcular e usar estes valores
          </button>
          <Link className="link-btn" href={backHref} style={{ textAlign: "center" }}>
            Cancelar
          </Link>
        </div>
      </form>
    </>
  );
}
