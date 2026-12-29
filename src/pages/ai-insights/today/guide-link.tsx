import { BookOpen } from "lucide-react";
import type { ReactNode } from "react";

/** The guide's articles a link from the app can open, so it opens the guide where it answers the question. */
export type GuideSection =
  | "tong-quan" | "du-bao-ban-hang" | "kha-nang-va-gioi-han"
  | "du-bao" | "du-bao-goc" | "mo-hinh-ai" | "du-lieu-dau-vao" | "yeu-to-anh-huong" | "lich-su-nhom-hang" | "phuong-phap-thay-the" | "khoang-du-bao" | "muc-ban-ngay-thuong"
  | "dieu-chinh" | "nguyen-tac-dieu-chinh" | "muc-ban" | "yeu-to-cua-hang"
  | "thu-trong-tuan" | "chu-ky-thang" | "khuyen-mai" | "dip-le" | "khuyen-mai-dip-le" | "dieu-chinh-khoang-du-bao"
  | "kiem-chung" | "cach-do-sai-so" | "quy-trinh-kiem-chung" | "so-sanh-phuong-phap" | "chat-luong-du-bao"
  | "ung-dung" | "canh-bao-het-hang" | "so-luong-de-xuat-nhap" | "ton-kho-du-phong" | "thuat-ngu";

export const GUIDE_PATH = "/app/forecast-guide";

export const guideHref = (section: GuideSection) => `${GUIDE_PATH}#${section}`;

/**
 * Layer 4: a link to the guide on how forecasts are made, opened in a new browser tab so the alert the owner was reading
 * stays where it was.
 */
export function GuideLink({ section, children, small = false }: { section: GuideSection; children: ReactNode; small?: boolean }) {
  return (
    <a className={`fc-guide-link${small ? " small" : ""}`} href={guideHref(section)} rel="noreferrer" target="_blank">
      <BookOpen aria-hidden="true" size={small ? 14 : 16} />
      <span>{children}</span>
    </a>
  );
}
