import { Input } from "@/components/ui/input";
import {
  DISPOSAL_METHODS,
  SCRAP_CAUSE_CODES,
  disposalMethodLabel,
  scrapCauseCodeLabel,
  type DisposalMethod,
  type ScrapCauseCode,
} from "@/types/scrap";

const SELECT_CLASS =
  "h-11 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-sm outline-none focus:border-[var(--erp-primary)] focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50";

/** The causes that mean physical damage, so the staff have to say what exactly happened. */
const DAMAGE_CAUSE_CODES: readonly ScrapCauseCode[] = ["DAMAGED", "QUALITY_FAIL"];

/**
 * Checks the dossier fields before the order is sent. The server refuses an order that leaves
 * one of them out, so the dialog says it up front instead of waiting for a failed request.
 *
 * On success the checked values come back narrowed, so the caller can send them without casting.
 */
export function validateDisposalFields(
  causeCode: ScrapCauseCode | "",
  disposalMethod: DisposalMethod | "",
  disposalLocation: string,
  causeDetail: string,
):
  | { ok: false; error: string }
  | {
      ok: true;
      causeCode: ScrapCauseCode;
      disposalMethod: DisposalMethod;
      disposalLocation: string;
      causeDetail: string | null;
    } {
  if (!causeCode) return { ok: false, error: "Vui lòng chọn nguyên nhân hủy hàng." };
  if (!disposalMethod) return { ok: false, error: "Vui lòng chọn phương thức tiêu hủy." };
  const location = disposalLocation.trim();
  if (!location) return { ok: false, error: "Vui lòng nhập địa điểm tiêu hủy." };
  if (location.length > 255) {
    return { ok: false, error: "Địa điểm tiêu hủy không được vượt quá 255 ký tự." };
  }
  // Only the causes that mean physical damage take a detail.
  const detail = causeDetail.trim();
  if (detail.length > 500) {
    return { ok: false, error: "Chi tiết lý do hư hỏng không được vượt quá 500 ký tự." };
  }
  if (DAMAGE_CAUSE_CODES.includes(causeCode) && !detail) {
    return { ok: false, error: "Vui lòng nhập chi tiết lý do hư hỏng." };
  }
  return {
    ok: true,
    causeCode,
    disposalMethod,
    disposalLocation: location,
    causeDetail: DAMAGE_CAUSE_CODES.includes(causeCode) ? detail : null,
  };
}

/**
 * The parts of the disposal dossier that staff state when they open a scrap order: the cause of the
 * loss, how the goods are destroyed and where. The tax rules ask for all three, so the server
 * refuses an order that leaves one of them out.
 *
 * The council members are not here: they are the approver and the staff member who wrote the
 * minutes, and the server writes them when the Owner approves the order.
 */
export function DisposalFields({
  causeCode,
  causeDetail,
  disposalLocation,
  disposalMethod,
  disabled,
  causeCodes,
  disabledCauseCodes,
  onCauseCodeChange,
  onCauseDetailChange,
  onDisposalLocationChange,
  onDisposalMethodChange,
}: {
  causeCode: ScrapCauseCode | "";
  causeDetail: string;
  disposalMethod: DisposalMethod | "";
  disposalLocation: string;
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
  onDisposalLocationChange: (value: string) => void;
}) {
  const codes = causeCodes ?? SCRAP_CAUSE_CODES;
  // The reason a cause cannot be picked for this lot, or null when it can.
  const blockedReason = (code: ScrapCauseCode) =>
    disabledCauseCodes?.find((entry) => entry.code === code)?.reason ?? null;
  // The detail is only asked for when the cause says the goods are damaged.
  const withDetail = DAMAGE_CAUSE_CODES.includes(causeCode as ScrapCauseCode);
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

        {withDetail ? (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="scrap-detail">
              Thêm chi tiết
            </label>
            <textarea
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--erp-primary)] focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={disabled}
              id="scrap-detail"
              maxLength={500}
              onChange={(event) => onCauseDetailChange(event.target.value)}
              placeholder="Ví dụ: bị chuột gặm, móp vỏ, ôi thiu"
              rows={3}
              value={causeDetail}
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Mô tả cụ thể tình trạng hàng hóa bị hư hỏng (tối đa 500 ký tự).
            </span>
          </div>
        ) : null}

        <div className="sm:col-span-2">
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="scrap-location">
            Địa điểm tiêu hủy
          </label>
          <Input
            disabled={disabled}
            id="scrap-location"
            maxLength={255}
            onChange={(event) => onDisposalLocationChange(event.target.value)}
            placeholder="Ví dụ: Khu xử lý Quận 1"
            value={disposalLocation}
          />
        </div>
      </div>
    </div>
  );
}
