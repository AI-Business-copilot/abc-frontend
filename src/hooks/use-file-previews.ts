import { useEffect, useRef, useState } from 'react';

/**
 * Đường dẫn tạm của các file đã chọn, để hiện ảnh trước khi tải lên.
 *
 * Object URL phải được thu hồi khi ảnh bị thay, nên mỗi lần danh sách file đổi thì tạo lại
 * toàn bộ và thu hồi các URL cũ.
 */
export function useFilePreviews(files: File[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  const filesRef = useRef(files);
  filesRef.current = files;

  // File là đối tượng mới mỗi lần chọn, nên danh tính của file không dùng làm dependency.
  const key = files.map((file) => `${file.name}:${file.size}:${file.lastModified}`).join('|');

  useEffect(() => {
    const created = filesRef.current.map((file) => URL.createObjectURL(file));
    setUrls(created);
    return () => created.forEach((url) => URL.revokeObjectURL(url));
  }, [key]);

  return urls;
}
