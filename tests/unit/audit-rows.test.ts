import { describe, expect, it, vi } from 'vitest';
import { emptyRow, rowsToAssignments, validateRows, type AuditRowDraft } from '@/pages/inventory/audit/audit-rows';

vi.mock('@/api/audit', () => ({ auditApi: {} }));
const row = (overrides: Partial<AuditRowDraft> = {}): AuditRowDraft => ({
  ...emptyRow('staff'),
  secondCounterUserId: 'second-staff',
  product: { id: 'product', name: 'Shirt', imageUrl: null, skuCount: 1, hasLotTracking: true },
  variant: { id: 'sku', sku: 'SKU', productName: 'Shirt', attributeText: '', onHand: 10 },
  lotItemId: 'lot-item', ...overrides,
});

describe('audit assignment rows', () => {
  it('creates independent rows with unique keys', () => {
    const first = emptyRow('staff');
    const second = emptyRow();
    expect(first.key).not.toBe(second.key);
    expect(second.assignedToUserId).toBe('');
    expect(first.product).toBeNull();
    expect(first.variant).toBeNull();
  });
  it('requires at least one row and all assignment selections', () => {
    expect(validateRows([])).toBeTruthy();
    for (const incomplete of [{ assignedToUserId: '' }, { secondCounterUserId: '' }, { secondCounterUserId: 'staff' }, { product: null }, { variant: null }]) {
      expect(validateRows([row(incomplete)])).toBeTruthy();
    }
  });
  it('requires a second counter who is not the assignee', () => {
    expect(validateRows([row({ secondCounterUserId: '' })])).toMatch(/người kiểm kê thứ hai/);
    expect(validateRows([row({ secondCounterUserId: 'staff' })])).toMatch(/phải khác người được giao/);
    expect(validateRows([row()])).toBeNull();
  });
  it('requires a lot that already exists on every row', () => {
    expect(validateRows([row({ lotItemId: '' })])).toMatch(/chọn một lô có sẵn/);
    expect(validateRows([row()])).toBeNull();
  });
  it('rejects the same SKU and lot twice, even for different staff', () => {
    expect(validateRows([row(), row({ assignedToUserId: 'other-staff' })])).toMatch(/trùng SKU và lô/);
    expect(validateRows([row(), row({ lotItemId: 'other-lot' })])).toBeNull();
  });
  it('sends both counters with the variant and lot item IDs, without UI state', () => {
    expect(rowsToAssignments([row(), row({ lotItemId: '' })])).toEqual([
      { assignedToUserId: 'staff', secondCounterUserId: 'second-staff', variantId: 'sku', lotItemId: 'lot-item' },
      { assignedToUserId: 'staff', secondCounterUserId: 'second-staff', variantId: 'sku', lotItemId: '' },
    ]);
  });
});
