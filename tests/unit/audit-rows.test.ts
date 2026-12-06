import { describe, expect, it, vi } from 'vitest';
import { emptyRow, rowsToAssignments, validateRows, type AuditRowDraft } from '@/pages/inventory/audit/audit-rows';

vi.mock('@/api/audit', () => ({ auditApi: {} }));
const row = (overrides: Partial<AuditRowDraft> = {}): AuditRowDraft => ({
  ...emptyRow('staff'),
  secondCounterUserId: 'checker',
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
    for (const incomplete of [{ assignedToUserId: '' }, { product: null }, { variant: null }]) {
      expect(validateRows([row(incomplete)])).toBeTruthy();
    }
  });
  it('requires a second counter who is not the assignee', () => {
    expect(validateRows([row({ secondCounterUserId: '' })])).toMatch(/người kiểm kê thứ hai/);
    expect(validateRows([row({ secondCounterUserId: 'staff' })])).toMatch(/phải khác người được giao/);
    expect(validateRows([row()])).toBeNull();
  });
  it('requires an existing lot on every row', () => {
    expect(validateRows([row({ lotItemId: '' })])).toMatch(/chọn một lô có sẵn/);
  });
  it('rejects the same SKU and lot twice', () => {
    expect(validateRows([row(), row({ assignedToUserId: 'other-staff' })])).toMatch(/trùng SKU và lô/);
    expect(validateRows([row(), row({ lotItemId: 'other-lot' })])).toBeNull();
  });
  it('sends both counters with the variant and lot item IDs, without UI state', () => {
    expect(rowsToAssignments([row()])).toEqual([
      { assignedToUserId: 'staff', secondCounterUserId: 'checker', variantId: 'sku', lotItemId: 'lot-item' },
    ]);
  });
});
