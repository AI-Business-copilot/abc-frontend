import { useState } from "react";

import { ImageViewer } from "@/components/common/image-viewer";
import type { ScrapImage, ScrapOrderCount, ScrapUser } from "@/types/scrap";
import { formatDateTime } from "./scrap-ui";

interface ImageGroup {
  key: string;
  name: string;
  images: ScrapImage[];
}

/**
 * The photos of one employee, keyed by uploader.
 *
 * The counters come first, so the order follows the two-person counting and a counter is named
 * even before any photo arrives. A photo is matched to a counter by the uploader, and the name
 * falls back to the uploader's own name for a photo filed by someone else.
 */
function groupImages(
  images: ScrapImage[],
  counts: ScrapOrderCount[] = [],
  createdByUser?: ScrapUser | null,
): ImageGroup[] {
  const groups = new Map<string, ImageGroup>();

  if (createdByUser) {
    groups.set(createdByUser.id, { key: createdByUser.id, name: createdByUser.fullName, images: [] });
  }
  for (const count of counts) {
    groups.set(count.counterUserId, {
      key: count.counterUserId,
      name: count.counterUser?.fullName ?? "Người kiểm kê",
      images: [],
    });
  }

  for (const image of images) {
    const group = groups.get(image.uploadedBy);
    if (group) {
      group.images.push(image);
      continue;
    }
    groups.set(image.uploadedBy, {
      key: image.uploadedBy,
      name: image.uploadedByName || "Nhân viên",
      images: [image],
    });
  }

  return [...groups.values()].filter((group) => group.images.length > 0);
}

/**
 * Evidence photos of one scrap order. Read-only: photos are created with the order and cannot be changed.
 * The photos are grouped by the employee who took them, so each counter's evidence stays together.
 */
export function ScrapGallery({
  images,
  counts,
  createdByUser,
  onImageError,
}: {
  images: ScrapImage[];
  /** The counters of the order, used to name the groups of photos. */
  counts?: ScrapOrderCount[];
  /** The employee who filed the order, so their photos are named first. */
  createdByUser?: ScrapUser | null;
  /** Called when a signed link fails to load (most likely expired) so the page can fetch fresh links. */
  onImageError: () => void;
}) {
  const [viewing, setViewing] = useState<number | null>(null);
  const groups = groupImages(images, counts, createdByUser);
  // The viewer walks the photos in the order they are shown, so the groups stay in order.
  const flat = groups.flatMap((group) => group.images);

  return (
    <div className="space-y-4">
      {images.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
          Phiếu này chưa có ảnh bằng chứng.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.key}>
            <p className="mb-2 text-sm font-medium text-slate-700">
              {group.name} ({group.images.length})
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {group.images.map((image) => {
                const index = flat.indexOf(image);
                return (
                  <li className="overflow-hidden rounded-xl border border-slate-200 bg-white" key={image.id}>
                    {image.url ? (
                      <button
                        aria-label={`Phóng to ảnh của ${group.name}`}
                        className="block aspect-[4/3] w-full bg-slate-100"
                        onClick={() => setViewing(index)}
                        type="button"
                      >
                        <img
                          alt={`Ảnh bằng chứng của ${group.name}`}
                          className="h-full w-full object-cover"
                          onError={onImageError}
                          src={image.url}
                        />
                      </button>
                    ) : (
                      <div className="grid aspect-[4/3] place-items-center bg-slate-100 text-sm text-slate-500">
                        Không tải được ảnh
                      </div>
                    )}
                    <div className="space-y-2 p-3 text-sm">
                      <p className="text-xs text-slate-500">{formatDateTime(image.createdAt)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {viewing !== null && (
        <ImageViewer
          alt="Ảnh bằng chứng"
          images={flat.map((image) => ({
            id: image.id,
            url: image.url ?? null,
            caption: `${image.uploadedByName} · ${formatDateTime(image.createdAt)}`,
          }))}
          index={viewing}
          onClose={() => setViewing(null)}
          onImageError={onImageError}
          onIndexChange={setViewing}
        />
      )}
    </div>
  );
}
