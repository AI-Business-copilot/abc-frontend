import { useState } from "react";

import { scrapApi } from "@/api/scrap";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useStaffMembers } from "@/pages/inventory/audit/audit-rows";
import type { ExpiringLot } from "@/types/scrap";
import { Modal } from "./scrap-ui";

const selectClass =
  "mb-3 w-full rounded-xl border-2 border-slate-300 p-2 text-sm outline-none focus:border-[var(--erp-primary)] focus:ring-4 focus:ring-emerald-100";

/**
 * The Owner hands a lot to one employee, who then files the scrap order.
 *
 * The evidence photos have to be taken by the person who stands in front of the goods, so the
 * Owner never files the order himself. The task is optional: a lot nobody was given can still
 * be scrapped by any employee, so the Owner only uses this to put the work on a desk.
 */
export function ScrapTaskDialog({
  lot,
  onClose,
  onAssigned,
}: {
  lot: ExpiringLot;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const { members, loading, error: membersError } = useStaffMembers();
  const [assignedToUserId, setAssignedToUserId] = useState(lot.scrapTask?.assignedToUserId ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!assignedToUserId) {
      setError("Hãy chọn nhân viên.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await scrapApi.assignScrapTask(lot.lotId, lot.id, assignedToUserId);
      onAssigned();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không giao được việc cho nhân viên.");
      setSubmitting(false);
    }
  };

  return (
    <Modal
      busy={submitting}
      footer={
        <>
          <Button disabled={submitting} onClick={onClose} type="button" variant="outline">
            Hủy
          </Button>
          <Button
            disabled={submitting || loading || !assignedToUserId}
            onClick={() => void submit()}
            type="button"
          >
            {submitting && <Spinner className="h-4 w-4" />}Giao việc
          </Button>
        </>
      }
      onClose={onClose}
      title="Giao việc hủy hàng"
    >
      <p className="mb-4 text-sm text-slate-600">
        {lot.variant.template.name} · {lot.variant.sku} · lô {lot.lotNumber}
      </p>
      <p className="mb-4 text-sm text-slate-500">
        Nhân viên được giao sẽ chụp ảnh và quét tem rồi lập phiếu hủy. Anh/chị vẫn duyệt phiếu
        sau đó.
      </p>
      {error && (
        <Alert className="mb-3" variant="destructive">
          {error}
        </Alert>
      )}
      {membersError && (
        <Alert className="mb-3" variant="destructive">
          {membersError}
        </Alert>
      )}

      {loading ? (
        <p className="mb-3 flex items-center gap-2 text-sm text-slate-500">
          <Spinner className="h-4 w-4" /> Đang tải danh sách nhân viên…
        </p>
      ) : members.length === 0 ? (
        <Alert className="mb-3">
          Cửa hàng chưa có nhân viên nào đang hoạt động.
        </Alert>
      ) : (
        <>
          <Label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="scrap-task-employee">
            Nhân viên lập phiếu
          </Label>
          <select
            className={selectClass}
            id="scrap-task-employee"
            onChange={(event) => {
              setAssignedToUserId(event.target.value);
              setError(null);
            }}
            value={assignedToUserId}
          >
            <option value="">-- Chọn nhân viên --</option>
            {members.map((member) => (
              <option key={member.user.id} value={member.user.id}>
                {member.user.fullName} ({member.user.email})
              </option>
            ))}
          </select>
        </>
      )}
    </Modal>
  );
}
