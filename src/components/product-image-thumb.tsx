import { useState } from "react";
import { getPrimaryImage } from "@/lib/image-utils";

/** Product thumbnail that shows a "Chưa có ảnh" placeholder when the image is missing or fails. */
export function ProductImageThumb({
  imageUrl,
  alt,
  size = 80,
}: {
  imageUrl?: string | null;
  alt: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const src = getPrimaryImage(imageUrl);
  const dimension = { height: size, width: size };

  if (!src || failed) {
    return (
      <div
        className="grid shrink-0 place-items-center rounded-md border border-gray-200 bg-gray-100 text-center text-[11px] leading-tight text-gray-400"
        style={dimension}
      >
        Chưa có ảnh
      </div>
    );
  }

  return (
    <img
      alt={alt}
      className="shrink-0 rounded-md border border-gray-200 object-cover"
      onError={() => setFailed(true)}
      src={src}
      style={dimension}
    />
  );
}
