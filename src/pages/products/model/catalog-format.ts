export const vnd = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.round(value || 0)) + ' đ';
export const compactVnd = (value: number) => {
  if (!value) return '0 đ';
  if (value >= 1_000_000_000) return (value / 1_000_000_000).toFixed(2).replace('.', ',') + ' tỷ';
  return new Intl.NumberFormat('vi-VN').format(Math.round(value)) + ' đ';
};

export const qty = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.max(0, Math.round(value || 0)));

// Hiển thị tồn theo đơn vị thật (hộp/thùng...) trước, kèm tồn đơn vị cơ sở để đối chiếu.
export function unitStockText(units: { name: string; isBase: boolean; onHand: number }[] | undefined, fallback: string) {
  const list = units || [];
  const base = list.find((unit) => unit.isBase);
  const extras = list.filter((unit) => !unit.isBase && unit.onHand > 0);
  const parts = extras.map((unit) => `${qty(unit.onHand)} ${unit.name}`);
  if (base) parts.push(`${qty(base.onHand)} ${base.name}`);
  return parts.length ? parts.join(' · ') : `0 ${fallback}`;
}

export function shelfText(shelf: { code: string | null; level: number; slot: number } | null | undefined) {
  if (!shelf) return 'Chưa gán kệ';
  return `Kệ ${shelf.code || '—'} · T${shelf.level} · Ô ${shelf.slot}`;
}
