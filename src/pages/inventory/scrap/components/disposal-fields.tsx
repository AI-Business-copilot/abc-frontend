import { useState } from "react";
import {
  Plus,
  X,
} from "lucide-react";
import {
  DISPOSAL_METHODS,
  SCRAP_CAUSE_CODES,
  disposalMethodLabel,
  scrapCauseCodeLabel,
  type DisposalMethod,
  type ScrapCauseCode,
} from "@/types/scrap";

const SELECT_CLASS =
  "h-11 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Checks the dossier fields before the order is sent. The cause and disposal method are required;
 * the damage detail is optional, so only its length is checked.
 *
 * On success the checked values come back narrowed, so the caller can send them without casting.
 */
export function validateDisposalFields(
  causeCode: ScrapCauseCode | "",
  disposalMethod: DisposalMethod | "",
  causeDetail: string,
):
  | { ok: false; error: string }
  | {
      ok: true;
      causeCode: ScrapCauseCode;
      disposalMethod: DisposalMethod;
      causeDetail: string | null;
    } {
  if (!causeCode) return { ok: false, error: "Vui lòng chọn nguyên nhân hủy hàng." };
  if (!disposalMethod) return { ok: false, error: "Vui lòng chọn phương thức tiêu hủy." };
  // Only the checked length applies; damage detail is optional for every cause.
  const detail = causeDetail.trim();
  if (detail.length > 100) {
    return { ok: false, error: "Chi tiết lý do hư hỏng không được vượt quá 100 ký tự." };
  }
  return {
    ok: true,
    causeCode,
    disposalMethod,
    causeDetail: detail || null,
  };
}

/**
 * The parts of the disposal dossier that staff state when they open a scrap order: the cause of the
 * loss and how the goods are destroyed. The tax rules ask for both, so the server refuses an order
 * that leaves one of them out.
 *
 * The council members are not here: they are the approver and the staff member who wrote the
 * minutes, and the server writes them when the Owner approves the order.
 */
export function DisposalFields({
  causeCode,
  causeDetail,
  disposalMethod,
  disabled,
  causeCodes,
  disabledCauseCodes,
  onCauseCodeChange,
  onCauseDetailChange,
  onDisposalMethodChange,
}: {
  causeCode: ScrapCauseCode | "";
  causeDetail: string;
  disposalMethod: DisposalMethod | "";
  disabled?: boolean;
  /** The causes that may be picked. All of them when left out. */
  causeCodes?: readonly ScrapCauseCode[];
  /**
   * The causes that cannot be picked for this lot, with the reason shown next to them. They stay
   * in the list so the staff sees every reason, but they are greyed out and cannot be chosen.
   */
  disabledCauseCodes?: readonly { code: ScrapCauseCode; reason: string }[];
  onCauseCodeChange: (value: ScrapCauseCode | "") => void;
  onCauseDetailChange: (value: string) => void;
  onDisposalMethodChange: (value: DisposalMethod | "") => void;
}) {
  const codes = causeCodes ?? SCRAP_CAUSE_CODES;
  // The reason a cause cannot be picked for this lot, or null when it can.
  const blockedReason = (code: ScrapCauseCode) =>
    disabledCauseCodes?.find((entry) => entry.code === code)?.reason ?? null;
  const [showDetail, setShowDetail] = useState(Boolean(causeDetail.trim()));
  return (
    <div className="mt-3">
      <p className="mb-2 text-sm font-medium text-slate-700">Hồ sơ tiêu hủy</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="scrap-cause">
            Nguyên nhân
          </label>
          <select
            className={SELECT_CLASS}
            disabled={disabled}
            id="scrap-cause"
            onChange={(event) => onCauseCodeChange(event.target.value as ScrapCauseCode | "")}
            value={causeCode}
          >
            <option value="">— Chọn nguyên nhân —</option>
            {codes.map((code) => {
              const reason = blockedReason(code);
              return (
                <option disabled={Boolean(reason)} key={code} value={code}>
                  {reason
                    ? `${scrapCauseCodeLabel[code]} — ${reason}`
                    : scrapCauseCodeLabel[code]}
                </option>
              );
            })}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="scrap-method">
            Phương thức tiêu hủy
          </label>
          <select
            className={SELECT_CLASS}
            disabled={disabled}
            id="scrap-method"
            onChange={(event) => onDisposalMethodChange(event.target.value as DisposalMethod | "")}
            value={disposalMethod}
          >
            <option value="">— Chọn phương thức —</option>
            {DISPOSAL_METHODS.map((method) => (
              <option key={method} value={method}>{disposalMethodLabel[method]}</option>
            ))}
          </select>
        </div>

        {showDetail ? (
          <div className="sm:col-span-2">
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700" htmlFor="scrap-detail">
                Chi tiết lý do hư hỏng
              </label>
              <button
                aria-label="Bỏ chi tiết"
                className="text-slate-500 hover:text-slate-700 disabled:opacity-50"
                disabled={disabled}
                onClick={() => {
                  onCauseDetailChange("");
                  setShowDetail(false);
                }}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#0f4c3a] focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={disabled}
              id="scrap-detail"
              maxLength={100}
              onChange={(event) => onCauseDetailChange(event.target.value)}
              placeholder="Ví dụ: bị chuột gặm, móp vỏ, ôi thiu"
              rows={3}
              value={causeDetail}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Mô tả cụ thể tình trạng hàng hóa bị hư hỏng (tối đa 100 ký tự).
            </span>
          </div>
        ) : (
          <div className="sm:col-span-2">
            <button
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={disabled}
              onClick={() => setShowDetail(true)}
              type="button"
            >
              <Plus className="h-4 w-4" />
              Thêm chi tiết
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
