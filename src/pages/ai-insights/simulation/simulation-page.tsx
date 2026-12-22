import { useEffect, useMemo, useState } from "react";
import { FlaskConical } from "lucide-react";
import { useSearchParams, Navigate } from "react-router-dom";

import {
  calculateProfitSimulation, getListPriceResponse, getPriceResponse, getSimulationBasis, type SimulationBasis, type SimulationResult,
} from "@/api/profit-simulation";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/hooks/use-permissions";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { dayOffset } from "../pos-format";
import { BasisCard } from "./basis-card";
import { ListPriceCard, listPriceRows } from "./list-price-card";
import { LotSimulation } from "./lot-simulation";
import { PriceResponseCard, priceRows, tableQuantities } from "./price-response-card";
import { ResultView } from "./result-view";
import { ScenarioForm } from "./scenario-form";
import {
  HORIZONS, PRESETS, SOURCE_TEXT, capToStock, formatNumber, parseDraft, parseExtraCost, presetActive, systemBaseline, tableMismatch, toInputs,
  type Draft, type FieldKey, type Horizon, type PresetId,
} from "./scenario";
import { VariantPicker } from "./variant-picker";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "../today/today.css";
import "../sales/sales.css";
import "./simulation.css";

const DEBOUNCE_MS = 350;
const parseDays = (value: string | null): Horizon => HORIZONS.find((days) => String(days) === value) ?? 7;

/** `requested` is the quantity the owner asked for in the scenario, before it was limited to the sellable stock. */
type Shown = { result: SimulationResult; baseline: Draft; scenario: Draft; requested: string; days: Horizon };

function Scenario({ basis, days, onDays, onReload }: { basis: SimulationBasis; days: Horizon; onDays: (days: Horizon) => void; onReload: () => void }) {
  const response = useLoad(() => getPriceResponse(basis.variant.id, days), [basis.variant.id, basis.asOf, days]);
  // What the price table expects to sell at each discount within the stock; its no-discount row is the reference.
  const table = useMemo(() => (response.data?.status === "READY" ? tableQuantities(priceRows(response.data.levels, null, null, basis.stock.sellable)) : []), [response.data, basis.stock.sellable]);
  const zeroUnits = table.find((row) => row.discountPercent === 0)?.quantity ?? null;
  const listResponse = useLoad(() => getListPriceResponse(basis.variant.id, days), [basis.variant.id, basis.asOf, days]);
  // What the list price table expects to sell at each price, without a discount and within the stock.
  const listTable = useMemo(() => (listResponse.data?.status === "READY"
    ? listPriceRows(listResponse.data, null, basis.stock.sellable).map((row) => ({ price: row.price, quantity: Math.round(row.sellable) }))
    : []), [listResponse.data, basis.stock.sellable]);
  const info = useMemo(() => systemBaseline(basis, days, zeroUnits), [basis, days, zeroUnits]);
  const [baselineEdits, setBaselineEdits] = useState<Partial<Draft>>({});
  const [overrides, setOverrides] = useState<Partial<Draft>>({});
  const [extraCost, setExtraCost] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [calc, setCalc] = useState({ loading: false, error: "" });
  const [retry, setRetry] = useState(0);

  const baseline: Draft = { ...info.draft, ...baselineEdits };
  const scenario: Draft = { ...baseline, ...overrides };
  const baselineParsed = parseDraft(baseline);
  const scenarioParsed = parseDraft(scenario);
  const extra = parseExtraCost(extraCost);
  const start = dayOffset(basis.today, 1);

  const request = useMemo(() => {
    if (!baselineParsed.ok || !scenarioParsed.ok || !extra.ok) return null;
    // Nothing is sold beyond the stock that can be sold now: both sides are worked out on at most that much.
    const baselineValues = capToStock(baselineParsed.values, basis.stock.sellable).values;
    const scenarioValues = capToStock(scenarioParsed.values, basis.stock.sellable).values;
    const body = {
      variantId: basis.variant.id, days, start,
      baseline: toInputs(baselineValues, extra.value === null ? null : "0.00"),
      scenario: toInputs(scenarioValues, extra.value),
    };
    return { key: JSON.stringify(body), body, baseline: baselineValues, scenario: scenarioValues, requested: scenarioParsed.values.quantity };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(baseline), JSON.stringify(scenario), extraCost, days, basis.variant.id, start]);

  useEffect(() => {
    if (!request) { setShown(null); setCalc({ loading: false, error: "" }); return; }
    let active = true;
    setCalc({ loading: true, error: "" });
    const timer = window.setTimeout(() => {
      calculateProfitSimulation(request.body)
        .then((result) => { if (active) { setShown({ result, baseline: request.baseline, scenario: request.scenario, requested: request.requested, days }); setCalc({ loading: false, error: "" }); } })
        .catch((error: unknown) => { if (active) { setShown(null); setCalc({ loading: false, error: error instanceof Error ? error.message : "Không thể tính kịch bản." }); } });
    }, DEBOUNCE_MS);
    return () => { active = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.key, retry]);

  const changeDays = (next: Horizon) => {
    const withoutQuantity = (draft: Partial<Draft>) => { const { quantity: _ignored, ...rest } = draft; return rest; };
    setBaselineEdits(withoutQuantity);
    setOverrides(withoutQuantity);
    onDays(next);
  };
  const changeScenario = (key: FieldKey, value: string) => {
    // With no starting quantity yet, what the owner types becomes the reference too, so both sides stay comparable.
    if (key === "quantity" && baseline.quantity.trim() === "") setBaselineEdits((previous) => ({ ...previous, quantity: value }));
    else setOverrides((previous) => ({ ...previous, [key]: value }));
  };
  // A discount from the price table sets the discount and the quantity the model expects at that discount together.
  const applyResponse = (discountPercent: number, quantity: number, referenceQuantity: number) => {
    if (baseline.quantity.trim() === "") setBaselineEdits((previous) => ({ ...previous, quantity: String(referenceQuantity) }));
    setOverrides((previous) => ({ ...previous, discountPercent: String(discountPercent), quantity: String(quantity) }));
  };
  // A price from the list price table sets that price, no discount and the quantity expected at it.
  const applyListPrice = (price: number, quantity: number, referenceQuantity: number) => {
    if (baseline.quantity.trim() === "") setBaselineEdits((previous) => ({ ...previous, quantity: String(referenceQuantity) }));
    setOverrides((previous) => ({ ...previous, price: String(price), discountPercent: "0", quantity: String(quantity) }));
  };
  const applyPreset = (id: PresetId) => {
    if (!baselineParsed.ok) return;
    const changes = PRESETS.find((preset) => preset.id === id)!.apply(baselineParsed.values);
    if (presetActive(id, baselineParsed, scenarioParsed)) {
      setOverrides((previous) => { const next = { ...previous }; for (const key of [...Object.keys(changes), "quantity"] as FieldKey[]) delete next[key]; return next; });
      return;
    }
    // A discount the price table knows brings its expected quantity along, so the result follows the estimate.
    const row = changes.discountPercent === undefined ? undefined : table.find((item) => item.discountPercent === Number(changes.discountPercent));
    setOverrides((previous) => ({ ...previous, ...changes, ...(row ? { quantity: String(row.quantity) } : {}) }));
  };
  // A scenario at another price than the starting one is checked against the list price table, at the same price against the discount table.
  const priceMoved = scenarioParsed.ok && baselineParsed.ok && Number(scenarioParsed.values.price) !== Number(baselineParsed.values.price);
  const listRow = priceMoved && scenarioParsed.ok && Number(scenarioParsed.values.discountPercent) === 0
    ? listTable.find((row) => row.price === Number(scenarioParsed.values.price)) : undefined;
  const listGap = listRow && scenarioParsed.ok ? Math.abs(Number(scenarioParsed.values.quantity) - listRow.quantity) : 0;
  const discountMismatch = priceMoved ? null : tableMismatch(scenarioParsed, table);
  const mismatch = discountMismatch
    ? { label: discountMismatch.discountPercent === 0 ? "mức không giảm giá" : `mức giảm ${discountMismatch.discountPercent}%`, quantity: discountMismatch.quantity }
    : listRow && listGap > 1 && listGap > listRow.quantity * 0.1
      ? { label: `giá bán ${listRow.price.toLocaleString("vi-VN")} đ`, quantity: listRow.quantity } : null;

  const inputProblem = !baselineParsed.ok ? baselineParsed.message : !scenarioParsed.ok ? scenarioParsed.message : !extra.ok ? extra.message : "";
  const sourceText = baselineEdits.quantity !== undefined ? "Mốc do bạn nhập" : SOURCE_TEXT[info.source];
  const typedQuantity = scenarioParsed.ok ? formatNumber(scenarioParsed.values.quantity) : "";

  return (
    <>
      <BasisCard basis={basis} days={days} info={info} onDays={changeDays} />
      <ScenarioForm
        baseline={baseline} baselineEdited={Object.keys(baselineEdits).length > 0} baselineParsed={baselineParsed}
        extraCost={extraCost} extraError={extra.ok ? "" : extra.message}
        onBaseline={(key, value) => setBaselineEdits((previous) => ({ ...previous, [key]: value }))}
        onExtraCost={setExtraCost} onPreset={applyPreset}
        onResetBaseline={() => setBaselineEdits({})}
        onResetScenario={() => { setOverrides({}); setExtraCost(""); }}
        onScenario={changeScenario} scenario={scenario} scenarioParsed={scenarioParsed} sourceText={sourceText}
      >
        <PriceResponseCard
          activeDiscount={scenarioParsed.ok ? Number(scenarioParsed.values.discountPercent) : null}
          basis={basis} cost={baselineParsed.ok ? Number(baselineParsed.values.unitCost) : null} days={days} embedded
          onApply={applyResponse} onRetry={response.reload}
          price={baselineParsed.ok ? Number(baselineParsed.values.price) : null}
          state={{ loading: response.loading, error: response.error ?? "", data: response.data ?? null }}
        />
        <ListPriceCard
          activePrice={scenarioParsed.ok && Number(scenarioParsed.values.discountPercent) === 0 ? Number(scenarioParsed.values.price) : null}
          basis={basis} cost={baselineParsed.ok ? Number(baselineParsed.values.unitCost) : null} days={days}
          onApply={applyListPrice} onRetry={listResponse.reload}
          state={{ loading: listResponse.loading, error: listResponse.error ?? "", data: listResponse.data ?? null }}
        />
      </ScenarioForm>
      {mismatch && (
        <div className="bd-notice warning sim-mismatch" role="status">
          <span>
            Số lượng {typedQuantity} cái khác với bảng ước lượng cho {mismatch.label} (khoảng {mismatch.quantity.toLocaleString("vi-VN")} cái),
            nên kết quả theo số bạn nhập chứ không theo ước lượng.
          </span>
          <Button onClick={() => setOverrides((previous) => ({ ...previous, quantity: String(mismatch.quantity) }))} size="sm" type="button" variant="outline">Lấy lại theo bảng</Button>
        </div>
      )}
      {calc.error && (
        <div className="sim-calc-error">
          <ErrorBox error={calc.error} />
          <Button onClick={() => setRetry((value) => value + 1)} size="sm" type="button" variant="outline">Thử lại</Button>
          {/tải lại/i.test(calc.error) && <Button onClick={onReload} size="sm" type="button" variant="outline">Tải lại thông tin mã hàng</Button>}
        </div>
      )}
      {!shown && !calc.error && (
        <div className="bd-empty-state compact" role="status">
          <h3>{calc.loading ? "Đang tính kết quả…" : "Chưa có kết quả"}</h3>
          <p>{inputProblem || "Nhập số lượng dự kiến bán để xem lợi nhuận gộp của kịch bản."}</p>
        </div>
      )}
      {shown && <ResultView basis={basis} baseline={shown.baseline} days={shown.days} requestedQuantity={shown.requested} result={shown.result} scenario={shown.scenario} updating={calc.loading} />}
    </>
  );
}

function SelectedVariant({ id, days, onDays, onLabel }: { id: string; days: Horizon; onDays: (days: Horizon) => void; onLabel: (label: string) => void }) {
  const result = useLoad(() => getSimulationBasis(id), [id]);
  useEffect(() => {
    if (result.data) onLabel(`${result.data.variant.name} · ${result.data.variant.sku}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.data]);
  return (
    <>
      {result.loading && <div className="bd-notice" role="status">Đang tải thông tin mã hàng…</div>}
      <ErrorBox error={result.error} />
      {result.error && <Button onClick={result.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
      {result.data && <Scenario basis={result.data} days={days} key={`${id}-${result.data.asOf}`} onDays={onDays} onReload={result.reload} />}
    </>
  );
}

function Workspace() {
  const [params, setParams] = useSearchParams();
  const variantId = params.get("variant");
  const lotItemId = params.get("lot");
  const days = parseDays(params.get("days"));
  const [label, setLabel] = useState<string | null>(null);
  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };
  if (lotItemId) {
    return (
      <main className="bd-page sim-page">
        <header className="ai-header">
          <div className="ai-header-main">
            <h1><FlaskConical aria-hidden="true" size={22} /> Mô phỏng khuyến mãi cho lô hàng</h1>
            <p>So sánh giữ giá với các mức giảm giá cho một lô sắp hết hạn, đến mốc xử lý: giảm nhiều thì bán được nhiều hơn nhưng tốn tiền giảm giá; phần còn lại ở mốc sẽ trả nhà cung cấp hoặc cách ly. Chỉ là phép thử: không thay đổi giá, tồn kho hay đơn hàng thật.</p>
          </div>
        </header>
        <LotSimulation key={lotItemId} lotItemId={lotItemId} />
      </main>
    );
  }
  return (
    <main className="bd-page sim-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1><FlaskConical aria-hidden="true" size={22} /> Mô phỏng lợi nhuận</h1>
          <p>Thử đổi giá, giảm giá hoặc số lượng bán của một mã hàng để xem lợi nhuận gộp thay đổi bao nhiêu. Chỉ là phép thử: không thay đổi giá, tồn kho hay đơn hàng thật.</p>
        </div>
      </header>
      <VariantPicker
        initialQuery={params.get("q") ?? ""} onSelect={(item) => { setLabel(`${item.name} · ${item.sku}`); update({ variant: item.id, q: undefined }); }}
        selectedId={variantId} selectedLabel={label}
      />
      {variantId
        ? <SelectedVariant days={days} id={variantId} key={variantId} onDays={(next) => update({ days: String(next) })} onLabel={setLabel} />
        : <div className="bd-empty-state compact"><h2>Chọn một mã hàng để bắt đầu</h2><p>Sau đó chọn một mức giảm trong bảng ước lượng để xem lợi nhuận gộp thay đổi thế nào.</p></div>}
    </main>
  );
}

export function SimulationPage() {
  // F10: guard im lang — thieu quyen thi ve `/app`, khong hien thong bao.
  const { can } = usePermissions();
  if (!can("analytics.read") || !can("finance.read")) return <Navigate replace to="/app" />;
  return (
    <AppLayout contentClassName="ai-insights-content">
      <Workspace />
    </AppLayout>
  );
}
