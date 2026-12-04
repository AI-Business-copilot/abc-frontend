const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The most orders the server lets one request bring forward. */
export const MAX_CREATED_ORDERS = 20;

/**
 * The ids in `?created=a,b` that point at orders the system just created. Anything that is not an order id is
 * dropped, so a mistyped or old link still opens the plain list.
 */
export function parseCreatedIds(value: string | null): string[] {
  if (!value) return [];
  const ids = value.split(",").map((part) => part.trim().toLowerCase()).filter((part) => UUID.test(part));
  return [...new Set(ids)].slice(0, MAX_CREATED_ORDERS);
}

export function createdOrdersNotice(count: number): string {
  return `Hệ thống vừa tạo ${count} đơn đặt mua từ gợi ý nhập hàng. Hãy liên hệ nhà cung cấp để xác nhận đơn.`;
}
