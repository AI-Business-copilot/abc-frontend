import { useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Camera, ImagePlus, X } from "lucide-react";
import { purchasesApi, type PhotoManifest } from "@/api/purchases";
import { useFilePreviews } from "@/hooks/use-file-previews";
import { formatDateTimeVi } from "@/lib/format";
import { ErrorBox, useLoad } from "./shared";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PHOTOS = 10;

export async function receiptPhotoManifest(files: File[]): Promise<PhotoManifest[]> {
  if (files.length > MAX_PHOTOS) throw new Error("Mỗi phiếu nhận được đính kèm tối đa 10 ảnh. Xóa ảnh cũ trước khi thêm ảnh mới.");
  return Promise.all(files.map(async file => {
    if (!globalThis.crypto?.subtle) throw new Error("Cần mở trang bằng HTTPS hoặc localhost để đính kèm ảnh.");
    const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return { name: file.name.slice(0, 150), size: file.size, sha256: Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("") };
  }));
}

export function ReceiptPhotoPicker({ files, onChange, review = false, extraActions, children }: { files: File[]; onChange: (files: File[]) => void; review?: boolean; extraActions?: ReactNode; children?: ReactNode }) {
  const camera = useRef<HTMLInputElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const previews = useFilePreviews(files);
  const add = (event: ChangeEvent<HTMLInputElement>) => {
    const added = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!added.length) return;
    if (files.length + added.length > MAX_PHOTOS) { setError(`Mỗi phiếu nhận được đính kèm tối đa 10 ảnh. Đã chọn ${files.length} ảnh, chỉ còn ${Math.max(0, MAX_PHOTOS - files.length)} chỗ. Chưa thêm ảnh nào; hãy chọn ít ảnh hơn hoặc xóa ảnh cũ trước.`); return; }
    if (added.some(file => !ACCEPT.split(",").includes(file.type) || !file.size || file.size > MAX_BYTES)) {
      setError("Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB/ảnh."); return;
    }
    setError(""); onChange([...files, ...added]);
  };
  return <section className="purchase-receipt-photos" aria-label="Ảnh giao nhận">
    <div className="purchase-receipt-photos-heading"><div><h3>Ảnh giao nhận ({files.length}/{MAX_PHOTOS})</h3>{!review && <p>Đính kèm ít nhất 1 ảnh phiếu giao hàng, nhãn thùng hoặc tình trạng hàng thực nhận.</p>}</div>
      {!review && <div className="purchase-actions"><button type="button" onClick={() => camera.current?.click()} disabled={files.length >= MAX_PHOTOS}><Camera size={18} /> Chụp ảnh</button><button type="button" onClick={() => chooser.current?.click()} disabled={files.length >= MAX_PHOTOS}><ImagePlus size={18} /> Chọn ảnh</button>{extraActions}</div>}
    </div>
    {!review && children}
    {!review && <><input ref={camera} hidden type="file" accept={ACCEPT} capture="environment" aria-label="Chụp ảnh giao nhận" onChange={add} /><input ref={chooser} hidden type="file" accept={ACCEPT} multiple aria-label="Chọn ảnh giao nhận" onChange={add} /><small>Tối đa 10 ảnh · 5 MB/ảnh · JPG, PNG, WebP. Để thay ảnh, xóa ảnh đã chọn rồi thêm ảnh mới.</small></>}
    {!review && files.length >= MAX_PHOTOS && <p role="status">Đã đủ 10 ảnh cho phiếu này. Xóa ít nhất 1 ảnh cũ để chụp hoặc chọn ảnh mới.</p>}
    {error && <p role="alert">{error}</p>}
    {!!files.length && <div className="purchase-receipt-photo-grid">{files.map((file, index) => <figure key={`${index}-${file.name}`}>
      <a href={previews[index]} target="_blank" rel="noreferrer"><img src={previews[index]} alt={`Ảnh giao nhận ${index + 1}`} /></a>
      <figcaption>Ảnh {index + 1}</figcaption>{!review && <button type="button" className="purchase-photo-remove" aria-label={`Bỏ ảnh ${index + 1}`} onClick={() => { setError(""); onChange(files.filter((_, i) => i !== index)); }}><X size={16} /></button>}
    </figure>)}</div>}
  </section>;
}

export function ReceiptPhotoGallery({ receiptId }: { receiptId: string }) {
  const result = useLoad(() => purchasesApi.receiptPhotos(receiptId), [receiptId]);
  return <section className="purchase-panel purchase-receipt-photos" aria-label="Ảnh giao nhận đã lưu">
    <div className="purchase-receipt-photos-heading"><h3>Ảnh giao nhận{result.data ? ` (${result.data.items.length})` : ""}</h3><button type="button" onClick={result.reload} disabled={result.loading}>Tải lại ảnh</button></div>
    <ErrorBox error={result.error} />{result.loading ? <p>Đang tải ảnh…</p> : result.data && (!result.data.items.length ? <p>Phiếu này chưa có ảnh giao nhận.</p> : <div className="purchase-receipt-photo-grid">{result.data.items.map((photo, index) => <figure key={photo.id}>
      {photo.url ? <a href={photo.url} target="_blank" rel="noreferrer"><img src={photo.url} alt={`Ảnh giao nhận ${index + 1}`} loading="lazy" /></a> : <p>Không tải được ảnh. Hãy tải lại.</p>}
      <figcaption>Ảnh {index + 1}<small>{photo.uploadedByName} · Lưu lúc {formatDateTimeVi(photo.uploadedAt)}</small></figcaption>
    </figure>)}</div>)}
  </section>;
}
