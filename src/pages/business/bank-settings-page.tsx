import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/app-layout";
import { bankSettingsApi, type BankAccountInput } from "@/api/bank-settings";
import { usePermissions } from "@/hooks/use-permissions";
import { ErrorBox, useAction, useLoad } from "@/pages/purchases/shared";

export function BankSettingsPage() {
  const { isOwner } = usePermissions();
  return <AppLayout>{isOwner ? <BankSettingsForm /> : <p role="alert">Chỉ chủ cửa hàng được xem và thiết lập tài khoản nhận tiền.</p>}</AppLayout>;
}

export function BankSettingsForm({ onSaved }: { onSaved?: () => void }) {
  const result = useLoad(bankSettingsApi.get, []);
  const action = useAction();
  const [form, setForm] = useState<BankAccountInput>({ bankBin: "", accountNumber: "", accountName: "" });
  const [verified, setVerified] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (result.data?.account) {
      const { bankBin, accountNumber, accountName } = result.data.account;
      setForm({ bankBin, accountNumber, accountName });
    }
  }, [result.data]);
  const change = (key: keyof BankAccountInput, value: string) => {
    setForm(old => ({ ...old, [key]: value })); setVerified(false); setSaved(false);
  };
  return <main className="mx-auto w-full max-w-2xl space-y-6 p-4 sm:p-8">
    <div><h1 className="text-2xl font-semibold">Ngân hàng nhận tiền</h1><p className="mt-2 text-slate-600">Thiết lập tài khoản nhận thanh toán chuyển khoản cho cửa hàng. Chỉ chủ cửa hàng được xem và sửa thông tin tại đây.</p></div>
    <ErrorBox error={result.error || action.error} />
    {result.loading ? <p role="status">Đang tải thông tin ngân hàng…</p> : result.data ? <form className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6" onSubmit={event => {
      event.preventDefault(); if (!verified) return;
      void action.run(async () => {
        await bankSettingsApi.save(form); setSaved(true); setVerified(false);
        onSaved?.();
        if (!onSaved) result.reload();
        window.dispatchEvent(new Event("store-bank-settings-saved"));
      });
    }}>
      <label className="block space-y-2"><span className="font-medium">Ngân hàng</span><select required value={form.bankBin} disabled={action.busy} onChange={event => change("bankBin", event.target.value)} className="w-full rounded-lg border border-slate-300 p-3"><option value="">Chọn ngân hàng nhận tiền</option>{result.data.banks.map(bank => <option key={bank.bin} value={bank.bin}>{bank.name}</option>)}</select></label>
      <label className="block space-y-2"><span className="font-medium">Số tài khoản</span><input required autoComplete="off" spellCheck={false} pattern="[A-Za-z0-9]{1,19}" maxLength={19} value={form.accountNumber} disabled={action.busy} onChange={event => change("accountNumber", event.target.value.trim())} className="w-full rounded-lg border border-slate-300 p-3" /></label>
      <label className="block space-y-2"><span className="font-medium">Tên chủ tài khoản</span><input required autoComplete="off" maxLength={100} value={form.accountName} disabled={action.busy} onChange={event => change("accountName", event.target.value.toUpperCase())} className="w-full rounded-lg border border-slate-300 p-3" placeholder="Tên đăng ký tại ngân hàng" /></label>
      <p className="text-sm text-slate-600">Kiểm tra kỹ số tài khoản trước khi lưu. QR mới sẽ nhận tiền vào tài khoản này; QR đã tạo cho đơn cũ giữ nguyên tài khoản nhận tiền.</p>
      <label className="flex items-start gap-3"><input type="checkbox" checked={verified} disabled={action.busy} onChange={event => setVerified(event.target.checked)} className="mt-1" /><span>Tôi đã kiểm tra và xác nhận đây là tài khoản nhận tiền của cửa hàng.</span></label>
      <button type="submit" disabled={!verified || action.busy} className="rounded-lg bg-[var(--erp-primary)] px-5 py-3 font-medium text-white disabled:opacity-50">{action.busy ? "Đang lưu…" : "Lưu tài khoản nhận tiền"}</button>
      {saved && <p role="status" className="text-emerald-800">Đã lưu tài khoản nhận tiền.</p>}
    </form> : <button type="button" onClick={result.reload}>Tải lại</button>}
  </main>;
}
