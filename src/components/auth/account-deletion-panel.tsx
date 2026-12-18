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
      setError(reason instanceof Error ? reason.message : "Kh?ng th? x?a t?i kho?n. Vui l?ng th? l?i.");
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
            <CardTitle className="text-red-700">X?a v?nh vi?n t?i kho?n</CardTitle>
          </div>
          <p className="card-subtitle text-gray-600">
            Ch? doanh nghi?p c? th? x?a t?i kho?n c?a m?nh b?ng c?ch b?m x?c nh?n b?n d??i.
          </p>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-red-800">
            T?i kho?n ??ng nh?p v? quy?n truy c?p c?a b?n s? b? x?a v?nh vi?n. D? li?u c?a h?ng,
            ch?ng t? v? t?i kho?n c?a nh?n vi?n v?n ???c gi? l?i. Thao t?c n?y kh?ng chuy?n quy?n
            ch? c?a h?ng cho ng??i kh?c v? kh?ng x?a t?i kho?n Google/Gmail c?a b?n.
          </p>
          <button
            type="button"
            onClick={() => { setError(""); setOpen(true); }}
            className="mt-4 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white"
          >
            X?a t?i kho?n c?a t?i
          </button>
        </CardContent>
      </Card>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-description" aria-busy={deleting} className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle size={24} />
            </div>
            <h3 id="delete-account-title" className="text-lg font-bold text-gray-900">X?c nh?n x?a v?nh vi?n t?i kho?n</h3>
            <p id="delete-account-description" className="mt-2 break-words text-sm text-gray-600">
              B?n c? ch?c mu?n x?a t?i kho?n <b>{profile?.user.email}</b>?
              {" "}B?n s? m?t quy?n truy c?p v? kh?ng th? kh?i ph?c t?i kho?n c?. D? li?u c?a h?ng v?n ???c gi? l?i.
            </p>

            {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => { setOpen(false); setError(""); }}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold"
              >
                H?y b?
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void deleteAccount()}
                className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {deleting ? "?ang x?a?" : "X?a t?i kho?n"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
