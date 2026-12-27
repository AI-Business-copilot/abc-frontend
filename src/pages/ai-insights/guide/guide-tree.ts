import type { GuideSection } from "../today/guide-link";

/**
 * The guide's tree: parts, their articles and the articles' own children. A node shows only when it has content of its own
 * or a child that shows, so articles still to be written stay out of the table of contents until they are. Ids are fixed:
 * links from the app open them, so a node keeps its id when it is renamed or moved.
 */
export interface GuideNode { id: string; title: string; keywords?: string[]; children?: GuideNode[] }

export const GUIDE_TREE: GuideNode[] = [
  { id: "tong-quan", title: "Tổng quan", children: [
    { id: "du-bao-ban-hang", title: "Dự báo bán hàng là gì", keywords: ["28 ngày", "quy trình"] },
    { id: "quy-trinh-du-bao", title: "Hệ thống dự báo như thế nào" },
    { id: "kha-nang-va-gioi-han", title: "Khả năng và giới hạn", keywords: ["sai số", "giới hạn"] },
  ] },
  { id: "du-bao", title: "Dự báo", children: [
    { id: "du-bao-goc", title: "Dự báo gốc", children: [
      { id: "mo-hinh-ai", title: "Mô hình AI", keywords: ["LightGBM", "cây quyết định"] },
      { id: "du-lieu-dau-vao", title: "Dữ liệu đầu vào", keywords: ["giảm giá", "khuyến mãi", "giá bán", "ngày nghỉ"] },
      { id: "yeu-to-anh-huong", title: "Các yếu tố ảnh hưởng đến dự báo", keywords: ["khuyến mãi", "đổi giá"] },
      { id: "lich-su-nhom-hang", title: "Đặc điểm bán hàng trong lịch sử", keywords: ["lịch sử bán", "nhóm hàng", "phản ứng", "danh mục"] },
    ] },
    { id: "phuong-phap-thay-the", title: "Phương pháp thay thế", keywords: ["cách tính đơn giản", "trung bình 28 ngày", "bán ít", "Croston", "SES"], children: [
      { id: "trung-binh-28-ngay", title: "Trung bình 28 ngày" },
      { id: "ses", title: "Làm mượt mũ (SES)" },
      { id: "croston-sba", title: "Croston-SBA" },
    ] },
    { id: "muc-ban-ngay-thuong", title: "Mức bán ngày thường" },
    { id: "khoang-du-bao", title: "Khoảng có thể bán", keywords: ["phân vị", "cận trên", "cận dưới"] },
  ] },
  { id: "dieu-chinh", title: "Điều chỉnh", keywords: ["điều chỉnh dự báo"], children: [
    { id: "nguyen-tac-dieu-chinh", title: "Nguyên tắc điều chỉnh dự báo", keywords: ["trạng thái", "co rút", "kiểm tra", "đang dùng", "chưa dùng"] },
    { id: "muc-ban", title: "Tự điều chỉnh mức bán", keywords: ["mức bán", "sai lệch"], children: [
      { id: "dieu-kien-muc-ban", title: "Các điều kiện áp dụng" },
      { id: "tuan-doi-chieu", title: "Các tuần dùng để đối chiếu" },
    ] },
    { id: "yeu-to-cua-hang", title: "Yếu tố của cửa hàng", children: [
      { id: "thu-trong-tuan", title: "Thứ trong tuần", keywords: ["cuối tuần", "thứ"] },
      { id: "chu-ky-thang", title: "Chu kỳ tháng", keywords: ["đầu tháng", "cuối tháng", "nhận lương"] },
      { id: "khuyen-mai", title: "Khuyến mãi", keywords: ["giảm giá"] },
      { id: "dip-le", title: "Dịp lễ", keywords: ["Tết", "Giáng sinh", "11/11", "tựu trường"], children: [
        { id: "dip-tet", title: "Tết" },
        { id: "dip-tang-qua", title: "Dịp tặng quà" },
        { id: "ngay-hoi-mua-sam", title: "Ngày hội mua sắm" },
        { id: "mua-tuu-truong", title: "Mùa tựu trường" },
      ] },
      { id: "khuyen-mai-dip-le", title: "Khuyến mãi trùng dịp lễ" },
    ] },
    { id: "hoc-va-kiem-tra", title: "Cách hệ thống học và kiểm tra điều chỉnh", children: [
      { id: "pham-vi-du-lieu", title: "Phạm vi dữ liệu dùng để học" },
      { id: "dieu-chinh-it-du-lieu", title: "Điều chỉnh khi còn ít dữ liệu" },
      { id: "kiem-tra-dieu-chinh", title: "Kiểm tra trước khi áp dụng" },
      { id: "trang-thai-dieu-chinh", title: "Trạng thái của các điều chỉnh" },
    ] },
    { id: "dieu-chinh-khoang-du-bao", title: "Điều chỉnh khoảng có thể bán" },
  ] },
  { id: "kiem-chung", title: "Kiểm chứng", children: [
    { id: "cach-do-sai-so", title: "Cách đo sai số", keywords: ["sai số", "WAPE", "MAE", "Bias"], children: [
      { id: "mae", title: "Sai số trung bình (MAE)" },
      { id: "wape", title: "Tỷ lệ sai số (WAPE)" },
      { id: "bias", title: "Xu hướng sai lệch (Bias)" },
    ] },
    { id: "quy-trinh-kiem-chung", title: "Dự báo được kiểm chứng thế nào", keywords: ["kiểm tra lại", "dự báo lùi"] },
    { id: "so-sanh-phuong-phap", title: "So sánh các phương pháp dự báo" },
    { id: "chat-luong-du-bao", title: "Nhãn chất lượng dự báo", keywords: ["độ tin cậy", "bán ít"] },
    { id: "sai-so-hang-ban-it", title: "Đánh giá mặt hàng bán ít" },
  ] },
  { id: "ung-dung", title: "Ứng dụng", children: [
    { id: "canh-bao-het-hang", title: "Cảnh báo hết hàng", keywords: ["nhập hàng", "tồn kho", "hàng có thể bán", "mốc xử lý", "cận hạn"] },
    { id: "so-luong-de-xuat-nhap", title: "Cách tính số lượng đề xuất nhập", keywords: ["gợi ý nhập hàng", "nhập bao nhiêu", "mức cần đặt hàng", "số lượng tối thiểu", "bội số"], children: [
      { id: "ton-kho-du-phong", title: "Tồn kho dự phòng", keywords: ["mức đáp ứng", "mức phục vụ", "tồn kho an toàn", "90%"] },
    ] },
    { id: "su-dung-du-bao", title: "Sử dụng dự báo trong kinh doanh" },
  ] },
  { id: "thuat-ngu", title: "Thuật ngữ" },
];

export const GUIDE_ROOT = "Cách hệ thống dự báo";

/** Where a link to an id the guide used before lands instead. The app's links use the new ids. */
export const GUIDE_ALIASES: Record<string, string> = {
  "gioi-han": "kha-nang-va-gioi-han", "mo-hinh": "mo-hinh-ai", "yeu-to": "yeu-to-anh-huong", "cach-don-gian": "phuong-phap-thay-the",
  "dac-diem": "lich-su-nhom-hang", "sai-so": "cach-do-sai-so", "do-tin-cay": "chat-luong-du-bao", "canh-bao": "canh-bao-het-hang",
  "goi-y-nhap-hang": "so-luong-de-xuat-nhap",
};

/** The tree with only the nodes that show: those with content, and parents of a node that shows. */
export function visibleTree(nodes: readonly GuideNode[], has: (id: string) => boolean): GuideNode[] {
  return nodes.flatMap((node) => {
    const children = node.children ? visibleTree(node.children, has) : [];
    if (!has(node.id) && !children.length) return [];
    return [{ ...node, children: children.length ? children : undefined }];
  });
}

/** The nodes in reading order: each parent before its children. */
export function flatten(nodes: readonly GuideNode[]): GuideNode[] {
  return nodes.flatMap((node) => [node, ...(node.children ? flatten(node.children) : [])]);
}

/** The node and its parents, outermost first; empty when the id is not in the tree. */
export function pathTo(nodes: readonly GuideNode[], id: string): GuideNode[] {
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = node.children ? pathTo(node.children, id) : [];
    if (below.length) return [node, ...below];
  }
  return [];
}

/** The article a hash opens: itself when it shows, what stands in for it when it does not, else the guide's home (null). */
export function resolveId(tree: readonly GuideNode[], raw: string): string | null {
  const id = decodeURIComponent(raw.replace(/^#/, ""));
  if (!id) return null;
  if (pathTo(tree, id).length) return id;
  const alias = GUIDE_ALIASES[id];
  return alias && pathTo(tree, alias).length ? alias : null;
}

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** The articles a search finds, by title or keyword, accents ignored. */
export function searchGuide(tree: readonly GuideNode[], query: string): GuideNode[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return flatten(tree).filter((node) => {
    const text = fold([node.title, ...(node.keywords ?? [])].join(" "));
    return words.every((word) => text.includes(word));
  });
}

export type { GuideSection };
