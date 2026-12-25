import { BookOpen } from "lucide-react";
import type { ReactNode } from "react";

/** The guide page's articles, so a link can open the guide where it answers the question. */
export type GuideSection =
  | "du-bao" | "gioi-han"
  | "mo-hinh" | "yeu-to" | "khoang-du-bao" | "cach-don-gian"
  | "dieu-chinh" | "muc-ban" | "thu-trong-tuan" | "chu-ky-thang" | "khuyen-mai" | "dip-le" | "khuyen-mai-dip-le" | "dac-diem"
  | "sai-so" | "kiem-chung" | "do-tin-cay"
  | "canh-bao" | "thuat-ngu";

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
