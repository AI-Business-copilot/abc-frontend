import { useId, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, X } from "lucide-react";
import { useFilePreviews } from "@/hooks/use-file-previews";

const ACCEPT = "image/jpeg,image/png,image/webp";
const MAX_PHOTOS = 5;

export function PaymentPhotos({ files, onChange, review = false }: { files: File[]; onChange: (files: File[]) => void; review?: boolean }) {
  const headingId = useId();
  const chooser = useRef<HTMLInputElement>(null);
  const previews = useFilePreviews(files);
  const [error, setError] = useState("");
  const add = (event: ChangeEvent<HTMLInputElement>) => {
    const added = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!added.length) return;
    if (files.length + added.length > MAX_PHOTOS) { setError("Tối đa 5 ảnh minh chứng."); return; }
    if (added.some(file => !ACCEPT.split(",").includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)) {
      setError("Chọn ảnh JPG, PNG hoặc WebP, tối đa 5 MB/ảnh."); return;
    }
    setError("");
    onChange([...files, ...added]);
  };

  return <section className="purchase-payment-photos" aria-labelledby={headingId}>
    <div className="purchase-payment-photos-heading">
      <span id={headingId}>Ảnh minh chứng{files.length ? ` (${files.length}/${MAX_PHOTOS})` : ""}</span>
      {!review && <button type="button" onClick={() => chooser.current?.click()} disabled={files.length >= MAX_PHOTOS}><ImagePlus size={16} aria-hidden="true" />Chọn ảnh</button>}
    </div>
    {!review && <input ref={chooser} hidden type="file" accept={ACCEPT} multiple aria-label="Minh chứng khoản trả (tối đa 5 ảnh)" onChange={add} />}
    {error && <small role="alert">{error}</small>}
    {!!files.length && <div className="purchase-payment-photo-grid">
      {files.map((file, index) => <div className="purchase-payment-photo" key={`${index}-${file.name}`}>
        <a href={previews[index]} target="_blank" rel="noopener noreferrer" aria-label={`Xem ảnh minh chứng ${index + 1}`}>
          <img src={previews[index]} alt={`Ảnh minh chứng ${index + 1}`} />
        </a>
        {!review && <button type="button" className="purchase-payment-photo-remove" aria-label={`Bỏ ảnh minh chứng ${index + 1}`} onClick={() => { setError(""); onChange(files.filter((_, i) => i !== index)); }}><X size={14} aria-hidden="true" /></button>}
      </div>)}
    </div>}
  </section>;
}
