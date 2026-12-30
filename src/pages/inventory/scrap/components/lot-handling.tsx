import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { scrapApi } from "@/api/scrap";
import { usePermissions } from "@/hooks/use-permissions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  canQuarantine,
  canReturnNow,
  capLine,
  handlingCounts,
  dayText,
  markLine,
  NEXT_ACTION,
  quarantineButtonText,
  quarantineLine,
  RETURN_STATUS,
  returnedLine,
  returnTermsLine,
  supplierLine,
  supplierPolicyLink,
  vendorReturnLink,
  type Tone,
} from "@/lib/lot-handling-text";
import type { LotHandling, LotReturnEvent, QuarantineEvent, QuarantineReason } from "@/types/scrap";
import { Modal } from "./scrap-ui";

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  bad: "bg-rose-50 text-rose-700 ring-rose-200",
  muted: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** A small pill: the lot's return status, or its quarantine progress. */
export function HandlingPill({ tone, children, title }: { tone: Tone; children: React.ReactNode; title?: string }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE[tone]}`} title={title}>{children}</span>;
}

/** The pills of one lot row: whether it can go back to the supplier, and how much of it is off the shelf. */
export function LotHandlingPills({ handling }: { handling: LotHandling | null | undefined }) {
  if (!handling) return null;
  const status = RETURN_STATUS[handling.return.status];
  const showReturn = handling.stage !== "BEFORE_MARK" || handling.return.status !== "NOT_STATED";
  return (
    <>
      {showReturn && <HandlingPill tone={status.tone} title={returnTermsLine(handling.return)}>{status.label}{handling.return.status === "ELIGIBLE" && handling.return.deadline ? ` · đến ${dayText(handling.return.deadline)}` : ""}</HandlingPill>}
      {(handling.returned?.quantity ?? 0) > 0 && <HandlingPill tone="good" title={returnedLine(handling) ?? undefined}>Đã trả NCC {handling.returned!.quantity.toLocaleString("vi-VN")} · còn {handling.stock.toLocaleString("vi-VN")}</HandlingPill>}
      {handling.quarantine !== "NONE" && <HandlingPill tone={handling.quarantine === "FULL" ? "muted" : "warn"}>{quarantineLine(handling)}</HandlingPill>}
      {handling.stage === "AT_MARK" && handling.nextAction !== "NONE" && <HandlingPill tone="warn" title={markLine(handling)}>Đến mốc xử lý</HandlingPill>}
    </>
  );
}

/** Every detail of the lot's handling, as lines: the mark, the return terms, the cap, the quarantine and what is next. */
export function LotHandlingDetails({ handling, canEditPolicy = false }: { handling: LotHandling; /** Shows the link to the supplier's return policy. */ canEditPolicy?: boolean }) {
  const cap = capLine(handling.return);
  return (
    <ul className="space-y-1 text-sm text-slate-700">
      <li>{markLine(handling)}.</li>
      <li>
        <strong>{RETURN_STATUS[handling.return.status].label}:</strong> {returnTermsLine(handling.return)}
        {handling.return.receipt ? ` Theo phiếu nhận ${handling.return.receipt.code}.` : handling.return.source === "POLICY" ? " Theo chính sách hiện hành của NCC." : ""}
      </li>
      <li>
        {supplierLine(handling.return)}.{" "}
        {canEditPolicy && (
          <Link className="font-semibold text-[#0f4c3a] underline" to={supplierPolicyLink(handling.return.supplier?.id)}>
            {handling.return.status === "NOT_STATED" ? "Khai chính sách đổi trả" : "Xem hoặc sửa chính sách đổi trả"}
          </Link>
        )}
      </li>
      {cap && <li>{cap}.</li>}
      {returnedLine(handling) && <li>{returnedLine(handling)}.</li>}
      {handling.return.status === "ELIGIBLE" && (
        <li>
          Có thể trả ngay: {handling.return.returnableQty.toLocaleString("vi-VN")} đơn vị
          {handling.defective ? ` (không tính ${handling.defective.toLocaleString("vi-VN")} hàng lỗi đã cách ly)` : ""}.
        </li>
      )}
      <li>Cách ly: {quarantineLine(handling)}.</li>
      <li><strong>Việc tiếp theo:</strong> {NEXT_ACTION[handling.nextAction]}.</li>
    </ul>
  );
}

/** One row of the lot's handling history: a quarantine confirmation or a return slip. */
export type HistoryRow =
  | { kind: "QUARANTINE"; at: string; event: QuarantineEvent }
  | { kind: "RETURN"; at: string; event: LotReturnEvent };

/** The lot's handling history, newest first: quarantines and return slips. Null while loading; `reloadKey` reads it again. */
export function useLotHistory(lotId: string | null | undefined, lotItemId: string, reloadKey = 0): HistoryRow[] | null {
  const [history, setHistory] = useState<{ key: string; rows: HistoryRow[] } | null>(null);
  const key = `${lotId}:${lotItemId}:${reloadKey}`;
  useEffect(() => {
    if (!lotId) return;
    let active = true;
    scrapApi.quarantineHistory(lotId, lotItemId)
      .then((result) => {
        if (!active) return;
        const rows: HistoryRow[] = [
          ...result.items.map((event) => ({ kind: "QUARANTINE" as const, at: event.createdAt, event })),
          ...(result.returns ?? []).map((event) => ({ kind: "RETURN" as const, at: event.createdAt, event })),
        ];
        setHistory({ key, rows: rows.sort((a, b) => b.at.localeCompare(a.at)) });
      })
      .catch(() => { if (active) setHistory({ key, rows: [] }); });
    return () => { active = false; };
  }, [key, lotId, lotItemId]);
  if (!lotId) return [];
  return history && history.key === key ? history.rows : null;
}

/** The history as a list: who quarantined how many and why, and which slip took how many back. */
export function LotHistoryList({ rows }: { rows: HistoryRow[] | null }) {
  if (rows === null) return <p className="text-xs text-slate-500">Đang tải…</p>;
  if (rows.length === 0) return <p className="text-xs text-slate-500">Chưa cách ly hay trả NCC lần nào.</p>;
  return (
    <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto text-xs text-slate-600">
      {rows.map((row) => row.kind === "QUARANTINE" ? (
        <li key={`q-${row.event.id}`}>
          {new Date(row.at).toLocaleString("vi-VN")} · {row.event.createdBy.fullName} <strong>cách ly {row.event.quantity}</strong>
          {row.event.reason === "DEFECTIVE" ? " hàng lỗi" : " (cận date)"} · tổng đã cách ly {row.event.totalAfter}
          {row.event.note ? ` · ${row.event.note}` : ""}
        </li>
      ) : (
        <li className={row.event.status === "CANCELLED" ? "text-slate-400 line-through" : "text-emerald-800"} key={`r-${row.event.id}`}>
          {new Date(row.at).toLocaleString("vi-VN")} · {row.event.createdBy.fullName} <strong>trả NCC {row.event.quantity}</strong>
          {row.event.supplier ? ` cho ${row.event.supplier.name}` : ""} · phiếu {row.event.returnCode}
          {row.event.status === "CANCELLED" ? " (đã hủy)" : ""}
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value, note, tone = "slate" }: { label: string; value: number; note?: string; tone?: "slate" | "emerald" | "amber" | "sky" }) {
  const colors = { slate: "bg-slate-50 text-slate-800", emerald: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-800", sky: "bg-sky-50 text-sky-800" }[tone];
  return (
    <div className={`rounded-lg p-2 text-center ${colors}`}>
      <p className="text-xs opacity-80">{label}</p>
      <p className="text-lg font-bold">{value.toLocaleString("vi-VN")}</p>
      {note && <p className="text-xs opacity-80">{note}</p>}
    </div>
  );
}

/** The lot's counts at a glance: returned to the supplier, quarantined (defective among them), on the shelf, still returnable. */
export function LotHandlingStats({ handling }: { handling: LotHandling }) {
  const c = handlingCounts(handling);
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
      <Tile label="Đã trả NCC" note={c.slips ? `${c.slips} phiếu` : "chưa trả"} tone="emerald" value={c.returned} />
      <Tile label="Còn lại của lô" value={c.stock} />
      <Tile label="Đã cách ly" note={c.defective ? `trong đó ${c.defective} lỗi` : undefined} tone="amber" value={c.quarantined} />
      <Tile label="Còn trên kệ" value={c.onShelf} />
      <Tile label="Còn trả NCC được" note={handling.return.status === "ELIGIBLE" ? undefined : RETURN_STATUS[handling.return.status].label} tone="sky" value={c.returnable} />
    </div>
  );
}

/**
 * Everything about the lot's handling at its mark, for the owner and the staff: the counts, the supplier's terms, and
 * the history of quarantines and return slips. It reads the lot as it is now (starting from `handling` when given), and
 * again when `reloadKey` changes.
 */
export function LotHandlingOverview({ lotId, lotItemId, handling: initial, reloadKey = 0, canEditPolicy = false }: {
  lotId: string | null | undefined; lotItemId: string; handling?: LotHandling | null; reloadKey?: number; canEditPolicy?: boolean;
}) {
  const [live, setLive] = useState<{ key: number; handling: LotHandling | null } | null>(null);
  // The screen's own handling is current when it opens; the lot is read again only when none was given or after an action.
  const reads = Boolean(lotId) && (!initial || reloadKey > 0);
  useEffect(() => {
    if (!lotId || !reads) return;
    let active = true;
    scrapApi.lotHandling(lotId, lotItemId)
      .then((result) => { if (active) setLive({ key: reloadKey, handling: result.handling }); })
      .catch(() => { /* keep what the screen already has */ });
    return () => { active = false; };
  }, [lotId, lotItemId, reloadKey, reads]);
  const history = useLotHistory(lotId, lotItemId, reloadKey);
  const handling = (reads && live?.key === reloadKey ? live.handling : null) ?? initial ?? null;
  if (!handling) return <p className="text-sm text-slate-500">{lotId ? "Đang tải tình hình xử lý lô…" : "Chưa có thông tin xử lý của lô."}</p>;
  return (
    <div className="space-y-3">
      <LotHandlingStats handling={handling} />
      <LotHandlingDetails canEditPolicy={canEditPolicy} handling={handling} />
      <div>
        <p className="text-sm font-semibold text-slate-700">Lịch sử xử lý</p>
        <LotHistoryList rows={history} />
      </div>
    </div>
  );
}

/**
 * The two ways to deal with a lot at its mark, side by side, so whoever handles it picks what fits the goods: a return
 * slip for what can still go back, and quarantine for what cannot or is defective. Each shows only when it is possible
 * now and the user may do it. Renders nothing when neither applies. The quarantine dialog opens in place.
 */
export function LotHandlingActions({ lot, handling, onDone, size = "sm", fallback = null }: {
  lot: { id: string; lotId: string | null | undefined; lotNumber: string; sku: string };
  handling: LotHandling | null | undefined;
  onDone?: (message: string) => void;
  size?: "sm" | "default";
  /** Shown instead when neither applies (e.g. a lot fully quarantined that waits for its expiry). */
  fallback?: React.ReactNode;
}) {
  const { can, isOwner } = usePermissions();
  const [open, setOpen] = useState(false);
  if (!handling || handling.stage === "BEFORE_MARK") return <>{fallback}</>;
  const returnTo = (isOwner || can("vendor_returns.create")) && canReturnNow(handling) ? vendorReturnLink(lot.id) : null;
  const quarantine = can("inventory.scrap.create") && Boolean(lot.lotId) && handling.stage !== "EXPIRED" && canQuarantine(handling);
  if (!returnTo && !quarantine) return <>{fallback}</>;
  return (
    <>
      {returnTo && (
        <Button asChild size={size}>
          <Link title={`Trả được ${handling.return.returnableQty.toLocaleString("vi-VN")} đơn vị`} to={returnTo}>Lập phiếu trả NCC</Link>
        </Button>
      )}
      {quarantine && (
        <Button onClick={() => setOpen(true)} size={size} type="button" variant={returnTo ? "outline" : "default"}>
          {quarantineButtonText(handling)}
        </Button>
      )}
      {open && lot.lotId && (
        <QuarantineDialog
          handling={handling}
          lot={{ id: lot.id, lotId: lot.lotId, lotNumber: lot.lotNumber, sku: lot.sku }}
          onClose={() => setOpen(false)}
          onDone={(message) => { setOpen(false); onDone?.(message); }}
        />
      )}
    </>
  );
}

/**
 * Staff confirm that they pulled a number of units of the lot off the shelf, and why: near expiry, or defective.
 * Near-expiry units can still go back to the supplier when the lot is eligible; defective ones do not, so they are
 * counted apart. Once the shelf is empty, marking more units as defective moves them over from the near-expiry quarantine.
 * The dialog also shows what return slips already took back and the history of both.
 */
export function QuarantineDialog({
  lot,
  handling,
  onClose,
  onDone,
}: {
  lot: { id: string; lotId: string; lotNumber: string; sku: string };
  handling: LotHandling;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const onShelf = Math.max(0, handling.stock - handling.quarantined);
  // The units that are already broken leave the sellable count, so they cannot be marked again.
  const broken = Math.max(handling.defective ?? 0, handling.broken ?? 0);
  const defective = Math.min(handling.quarantined, handling.defective ?? 0);
  const limitOf = (value: QuarantineReason) => (value === "DEFECTIVE" ? Math.max(0, handling.stock - broken) : onShelf);
  const [reason, setReason] = useState<QuarantineReason>(onShelf > 0 ? "NEAR_EXPIRY" : "DEFECTIVE");
  const [quantity, setQuantity] = useState(String(onShelf > 0 ? onShelf : limitOf("DEFECTIVE")));
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limit = limitOf(reason);

  const history = useLotHistory(lot.lotId, lot.id);

  const chooseReason = (value: QuarantineReason) => {
    setReason(value);
    setError(null);
    // Keep what was typed when it still fits; otherwise offer the most that can be quarantined for that reason.
    if (!/^\d+$/.test(quantity.trim()) || Number(quantity) > limitOf(value) || Number(quantity) <= 0) setQuantity(String(limitOf(value)));
  };

  const submit = async () => {
    const value = Number(quantity);
    if (!/^\d+$/.test(quantity.trim()) || value <= 0) { setError("Số lượng cách ly phải là số nguyên lớn hơn 0."); return; }
    if (value > limit) {
      setError(reason === "DEFECTIVE"
        ? `Lô còn ${handling.stock} đơn vị, đã ghi nhận ${broken} hàng lỗi, nên chỉ ghi nhận thêm tối đa ${limit} đơn vị lỗi.`
        : `Chỉ còn ${onShelf} đơn vị trên kệ chưa cách ly.`);
      return;
    }
    if (note.length > 100) { setError("Ghi chú tối đa 100 ký tự."); return; }
    setBusy(true); setError(null);
    try {
      const result = await scrapApi.quarantineLot(lot.lotId, lot.id, { quantity: value, note, reason });
      const what = reason === "DEFECTIVE" ? `${value} đơn vị hàng lỗi` : `${value} đơn vị`;
      onDone(result.quarantine.state === "FULL"
        ? `Đã cách ly ${what} lô ${lot.lotNumber}; toàn bộ ${result.quarantine.stock} đơn vị còn lại đã ở khu cách ly.`
        : `Đã cách ly thêm ${what} lô ${lot.lotNumber} (tổng ${result.quarantine.quantity}/${result.quarantine.stock}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cách ly được lô hàng.");
      setBusy(false);
    }
  };

  const typed = Number(quantity);
  const fromQuarantine = reason === "DEFECTIVE" && Number.isFinite(typed) && typed > onShelf ? Math.min(typed, limit) - onShelf : 0;

  return (
    <Modal
      busy={busy}
      onClose={onClose}
      title={`Cách ly lô ${lot.lotNumber} · ${lot.sku}`}
      footer={
        <>
          <Button disabled={busy} onClick={onClose} type="button" variant="outline">Hủy</Button>
          <Button disabled={busy || limit <= 0} onClick={() => void submit()} type="button">{busy ? "Đang lưu…" : "Xác nhận đã cách ly"}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Gỡ hàng của lô khỏi kệ bán, để riêng ở khu cách ly, rồi xác nhận số lượng đã gỡ. Hàng cách ly vì cận date vẫn có thể
          tạo phiếu trả nhà cung cấp nếu lô đủ điều kiện; hàng lỗi được tính riêng và không trả NCC theo chính sách cận date.
          Hàng ghi nhận là lỗi sẽ bị trừ khỏi số lượng dùng được của lô, nên phần còn lại vẫn bán được.
        </p>
        <LotHandlingStats handling={handling} />
        {canReturnNow(handling) && (
          <Alert>
            Lô đang đủ điều kiện trả NCC ({returnTermsLine(handling.return)}), còn trả được {handling.return.returnableQty.toLocaleString("vi-VN")} đơn vị.
            Hàng còn tốt nên{" "}
            <Link className="font-semibold text-[#0f4c3a] underline" to={vendorReturnLink(lot.id)}>tạo phiếu trả nhà cung cấp</Link>; chỉ cách ly
            phần hàng lỗi hoặc phần chưa trả kịp.
          </Alert>
        )}
        {error && <Alert variant="destructive">{error}</Alert>}
        <fieldset className="text-sm">
          <legend className="font-medium text-slate-700">Lý do cách ly</legend>
          <div className="mt-1 flex flex-wrap gap-4">
            <label className="flex items-center gap-2">
              <input checked={reason === "NEAR_EXPIRY"} disabled={busy || onShelf <= 0} name="quarantine-reason" onChange={() => chooseReason("NEAR_EXPIRY")} type="radio" />
              Cận date (vẫn trả NCC được nếu đủ điều kiện)
            </label>
            <label className="flex items-center gap-2">
              <input checked={reason === "DEFECTIVE"} disabled={busy || limitOf("DEFECTIVE") <= 0} name="quarantine-reason" onChange={() => chooseReason("DEFECTIVE")} type="radio" />
              Hàng lỗi (không trả NCC)
            </label>
          </div>
        </fieldset>
        <label className="block text-sm font-medium text-slate-700">
          {reason === "DEFECTIVE" ? "Số lượng hàng lỗi vừa cách ly" : "Số lượng vừa cách ly"}
          <input
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            disabled={busy || limit <= 0}
            max={limit}
            min={1}
            onChange={(event) => setQuantity(event.target.value)}
            step={1}
            type="number"
            value={quantity}
          />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            {reason === "DEFECTIVE"
              ? `Tối đa ${limit}. Lấy từ hàng trên kệ trước${handling.quarantined - defective > 0 ? `, rồi tới hàng đã cách ly vì cận date` : ""}. Số lượng này bị trừ khỏi phần dùng được của lô.`
              : "Mặc định là toàn bộ phần còn trên kệ. Có thể cách ly dần nhiều lần."}
            {fromQuarantine > 0 ? ` ${fromQuarantine} đơn vị sẽ chuyển từ hàng cách ly cận date sang hàng lỗi.` : ""}
          </span>
        </label>
        {showNote ? (
          <label className="block text-sm font-medium text-slate-700">
            <span className="mb-1 flex items-center justify-between">
              Ghi chú (không bắt buộc)
              <button
                aria-label="Bỏ ghi chú"
                className="text-slate-500 hover:text-slate-700 disabled:opacity-50"
                disabled={busy}
                onClick={() => {
                  setNote("");
                  setShowNote(false);
                }}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              disabled={busy}
              maxLength={100}
              onChange={(event) => setNote(event.target.value)}
              placeholder={reason === "DEFECTIVE" ? "Ví dụ: móp vỏ, rò rỉ" : "Ví dụ: để ở kệ cách ly số 2"}
              value={note}
            />
          </label>
        ) : (
          <button
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            disabled={busy}
            onClick={() => setShowNote(true)}
            type="button"
          >
            <Plus className="h-4 w-4" />
            Thêm ghi chú
          </button>
        )}
        <div>
          <p className="text-sm font-semibold text-slate-700">Lịch sử xử lý</p>
          <LotHistoryList rows={history} />
        </div>
      </div>
    </Modal>
  );
}
