import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface QrSvgProps {
  value: string;
  /** The width of the code in pixels. */
  size?: number;
  className?: string;
}

/**
 * A QR code for a short code, like the LI-2026-00001 printed on the label of a lot item.
 *
 * The QR holds the code and nothing else: the app reads the string and asks the backend what
 * it points at, so a label stays valid even when the data behind it changes.
 */
export function QrSvg({ value, size = 120, className = "" }: QrSvgProps) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    if (!value) {
      setDataUrl("");
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(String(value).trim(), {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl("");
      });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!value) {
    return <span className="text-[11px] text-gray-400 italic">Chưa có mã</span>;
  }

  if (!dataUrl) {
    return <span className="text-[11px] text-gray-400 italic">Không tạo được mã</span>;
  }

  return <img alt={String(value)} className={className} height={size} src={dataUrl} width={size} />;
}
