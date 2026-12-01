import { Camera, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

export function AttendanceCameraModal({
  open,
  title,
  confirmLabel,
  saving,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  saving: boolean;
  onClose: () => void;
  onConfirm: (photo: Blob) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraError, setCameraError] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stream: MediaStream | null = null;
    setCameraError("");
    setPhoto(null);
    setPreviewUrl("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Trình duyệt không hỗ trợ camera. Hãy mở trang bằng HTTPS hoặc localhost.");
      return;
    }
    void navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } })
      .then((camera) => {
        if (!active) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = camera;
        if (videoRef.current) videoRef.current.srcObject = camera;
      })
      .catch(() => {
        if (active) setCameraError("Không mở được camera. Hãy cấp quyền camera cho trình duyệt rồi thử lại.");
      });
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const capture = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError("Camera chưa sẵn sàng. Vui lòng đợi hình ảnh xuất hiện rồi chụp lại.");
      return;
    }
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("Không xử lý được ảnh chụp. Hãy thử lại.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const captured = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
    if (!captured) {
      setCameraError("Không tạo được ảnh chụp. Hãy thử lại.");
      return;
    }
    setPhoto(captured);
    setPreviewUrl(URL.createObjectURL(captured));
    setCameraError("");
  };

  return (
    <Modal onClose={onClose} open={open} title={title}>
      <div className="space-y-4">
        <p className="text-sm leading-6 text-slate-600">
          Chụp ảnh trực tiếp tại cửa hàng. Ảnh sẽ được lưu cùng thời điểm chấm công.
        </p>
        {cameraError && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{cameraError}</p>}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
          {previewUrl ? (
            <img alt="Ảnh chấm công vừa chụp" className="max-h-[55vh] w-full object-contain" src={previewUrl} />
          ) : (
            <video autoPlay className="max-h-[55vh] min-h-56 w-full object-contain" muted playsInline ref={videoRef} />
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {photo ? (
            <Button disabled={saving} onClick={() => { setPhoto(null); setPreviewUrl(""); }} type="button" variant="outline">
              <RotateCcw size={16} /> Chụp lại
            </Button>
          ) : (
            <Button disabled={saving || Boolean(cameraError)} onClick={() => void capture()} type="button" variant="outline">
              <Camera size={16} /> Chụp ảnh
            </Button>
          )}
          <Button disabled={!photo || saving} onClick={() => photo && void onConfirm(photo)} type="button">
            {saving ? "Đang lưu…" : confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
