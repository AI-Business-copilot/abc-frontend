import { useRef, useState } from "react";

import { AlertTriangle, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiJson } from "@/lib/api-client";
import { supabase } from "@/lib/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function AccountDeletionPanel() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const deletionInProgress = useRef(false);
  const canDelete = profile?.canDeleteAccount === true;

  async function deleteAccount() {
    if (!canDelete || deletionInProgress.current) return;
    deletionInProgress.current = true;
    setDeleting(true);
    setError("");
    try {
      const result = await apiJson<{ status: "deleted" | "pending" }>("/auth/me", {
        method: "DELETE",
      });
      // Auth may already be deleted; clear the local session without a remote call.
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Deletion is accepted; always leave the workspace.
      }
      window.location.replace(`/login?accountDeletion=${result.status}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể xóa tài khoản. Vui lòng thử lại.");
      deletionInProgress.current = false;
      setDeleting(false);
    }
  }

  if (!canDelete) return null;

  return (
    <>
      <Card className="border-red-200">
        <CardHeader>
          <div className="card-heading-row text-red-600">
            <Trash2 size={18} />
            <CardTitle className="text-red-700">Xóa vĩnh viễn tài khoản</CardTitle>
          </div>
          <p className="card-subtitle text-gray-600">
            Chủ doanh nghiệp có thể xóa tài khoản của mình bằng cách bấm xác nhận bên dưới.
          </p>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-red-800">
            Tài khoản đăng nhập và quyền truy cập của bạn sẽ bị xóa vĩnh viễn. Dữ liệu cửa hàng,
            chứng từ và tài khoản của nhân viên vẫn được giữ lại. Thao tác này không chuyển quyền
            chủ cửa hàng cho người khác và không xóa tài khoản Google/Gmail của bạn.
          </p>
          <button
            type="button"
            onClick={() => { setError(""); setOpen(true); }}
            className="mt-4 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Xóa tài khoản của tôi
          </button>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-description" aria-busy={deleting} className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle size={24} />
            </div>
            <h3 id="delete-account-title" className="text-lg font-bold text-gray-900">Xác nhận xóa vĩnh viễn tài khoản</h3>
            <p id="delete-account-description" className="mt-2 break-words text-sm text-gray-600">
              Bạn có chắc muốn xóa tài khoản <b>{profile?.user.email}</b>?
              {" "}Bạn sẽ mất quyền truy cập và không thể khôi phục tài khoản cũ. Dữ liệu cửa hàng vẫn được giữ lại.
            </p>

            {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => { setOpen(false); setError(""); }}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void deleteAccount()}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {deleting ? "Đang xóa…" : "Xóa tài khoản"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
