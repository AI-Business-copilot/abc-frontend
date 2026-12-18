import { MemoryRouter, Route, Routes, matchRoutes } from 'react-router-dom';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { router } from '@/app/router';
import { AppLayout } from '@/components/layout/app-layout';
import { VendorReturnsPage } from '@/pages/returns/vendor-returns-page';
import { SaleDetail } from '@/pages/sales/sale-detail';
import { returnsApi } from '@/api/returns';

const mockOrderDetail = {
  id: 'ord-1',
  orderCode: 'POS-999',
  status: 'COMPLETED' as const,
  cashierId: 'u-1',
  shiftId: 's-1',
  createdAt: '2026-12-01T01:00:00Z',
  totalGrossAmount: '200000',
  discountAmount: '0',
  totalNetAmount: '200000',
  customer: { id: 'c-1', name: 'Anh Minh', phone: '0909123456' },
  promotionId: null,
  promotionSnapshot: null,
  orderItems: [
    {
      id: 'oi-1',
      variantId: 'v-1',
      quantity: 3,
      unitPrice: '50000',
      discountAmount: '0',
      subtotal: '150000',
      variant: { sku: 'AT01-M', template: { name: 'Áo thun Basic' } },
      lotItem: null,
    },
  ],
  orderPayments: [
    { id: 'p-1', paymentMethod: 'CASH' as const, amount: '200000', paymentReference: null, createdAt: '2026-12-01T01:00:00Z' },
  ],
  inventoryLedger: [],
  customerReturns: [
    {
      id: 'ret-1',
      returnCode: 'RET-888123',
      status: 'COMPLETED',
      refundMethod: 'EXCHANGE_OFFSET',
      totalRefundAmount: '50000',
      createdAt: '2026-12-01T01:10:00Z',
      cashier: { id: 'u-1', fullName: 'Thu ngân A', email: 'a@shop.vn' },
      orders: [{ id: 'ord-exc', orderCode: 'EXC-777', totalNetAmount: '100000', createdAt: '2026-12-01T01:10:00Z' }],
      customerReturnItems: [
        {
          id: 'ri-1',
          orderItemId: 'oi-1',
          variantId: 'v-1',
          returnQty: 1,
          refundUnitPrice: '50000',
          refundAmount: '50000',
          itemCondition: 'RESTOCKABLE' as const,
          returnReason: 'Đổi size L',
          variant: { id: 'v-1', sku: 'AT01-M', template: { name: 'Áo thun Basic', unitOfMeasure: 'Cái' } },
          lotItem: null,
        },
      ],
    },
  ],
  exchangeFromReturn: null,
};

vi.mock('@/api/sales', () => ({
  salesApi: {
    order: vi.fn().mockImplementation(async () => mockOrderDetail),
    shift: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('@/api/returns', () => ({
  returnsApi: {
    createVendorReturn: vi.fn(),
    getSuppliers: vi.fn().mockResolvedValue([
      { id: 'sup-1', name: 'NCC Minh Anh', phone: '0909000111', contactPerson: 'Lan', debtAmount: 300000 },
    ]),
    listVendorReturns: vi.fn().mockResolvedValue({
      items: [
        {
          id: 'vr-1',
          returnCode: 'VRET-1001',
          createdAt: '2026-12-01T10:00:00Z',
          status: 'COMPLETED',
          totalReturnValue: 90000,
          supplierId: 'sup-1',
          receiptId: 'rec-1',
          receipt: { id: 'rec-1', receiptCode: 'REC-001', receivedAt: '2026-11-30T10:00:00Z' },
          supplier: { id: 'sup-1', name: 'NCC Minh Anh', phone: '0909000111', debtAmount: 210000 },
          createdByUser: { id: 'u-1', fullName: 'Chủ shop', email: 'owner@shop.vn' },
          items: [{ id: 'vri-1', returnQty: 2, returnUnitPrice: 45000, variant: { id: 'v-1', sku: 'AT-01', name: 'Áo thun', unitOfMeasure: 'Cái' }, lot: null }],
        },
      ],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    }),
    getVendorReturn: vi.fn().mockResolvedValue({
      id: 'vr-1',
      returnCode: 'VRET-1001',
      createdAt: '2026-12-01T10:00:00Z',
      status: 'COMPLETED',
      totalReturnValue: 90000,
      supplierId: 'sup-1',
      receiptId: 'rec-1',
      receipt: { id: 'rec-1', receiptCode: 'REC-001', receivedAt: '2026-11-30T10:00:00Z' },
      supplier: { id: 'sup-1', name: 'NCC Minh Anh', phone: '0909000111', debtAmount: 210000 },
      createdByUser: { id: 'u-1', fullName: 'Chủ shop', email: 'owner@shop.vn' },
      items: [{ id: 'vri-1', returnQty: 2, returnUnitPrice: 45000, variant: { id: 'v-1', sku: 'AT-01', name: 'Áo thun', unitOfMeasure: 'Cái' }, lot: null }],
    }),
  },
}));

vi.mock('@/api/purchases', () => ({
  purchasesApi: {
    receipts: vi.fn().mockResolvedValue({
      items: [
        {
          id: 'rec-1',
          receiptCode: 'REC-001',
          poId: 'po-1',
          status: 'RECEIVED',
          receivedAt: '2026-11-30T10:00:00Z',
          totalAmount: '450000',
          paidAmount: '150000',
          debtAmount: '300000',
          supplier: { id: 'sup-1', name: 'NCC Minh Anh' },
        },
      ],
      pagination: { page: 1, pageSize: 30, total: 1, totalPages: 1 },
    }),
    receipt: vi.fn().mockResolvedValue({
      id: 'rec-1',
      receiptCode: 'REC-001',
      poId: 'po-1',
      status: 'RECEIVED',
      receivedAt: '2026-11-30T10:00:00Z',
      totalAmount: '450000',
      paidAmount: '150000',
      debtAmount: '300000',
      supplier: { id: 'sup-1', name: 'NCC Minh Anh' },
      purchaseReceiptItems: [
        {
          id: 'pri-1',
          variant: { id: 'v-1', sku: 'AT-01', template: { name: 'Áo thun', unitOfMeasure: 'Cái', hasLotTracking: false } },
          receivedQty: 10,
          actualCost: '45000',
          subtotal: '450000',
          lot: null,
        },
      ],
      inventoryLedger: [],
      vendorReturns: [],
    }),
  },
}));

vi.mock('@/api/inventory', () => ({
  inventoryApi: {
    searchVariants: vi.fn().mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'v-1',
          sku: 'AT-01',
          barcode: null,
          productName: 'Áo thun',
          imageUrl: null,
          unit: 'Cái',
          hasLotTracking: false,
          categoryId: null,
          categoryName: null,
          costPrice: 45000,
          basePrice: 120000,
          onHand: 8,
          damagedQuantity: 2,
          attributeText: '',
        },
      ],
      categories: [],
    }),
    getVariantLots: vi.fn().mockResolvedValue({ lots: [] }),
  },
}));

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ profile: null, logout: vi.fn() }),
}));
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: () => true, isOwner: true, isSystemAdmin: false }),
}));
vi.mock('@/components/layout/notification-bell', () => ({ NotificationBell: () => null }));

it('routes split F05/F06 return pages cleanly through the module launcher', () => {
  expect(matchRoutes(router.routes, '/sales/returns')?.at(-1)?.route.path).toBe('/sales/returns');
  expect(matchRoutes(router.routes, '/purchases/returns')?.at(-1)?.route.path).toBe('/purchases/returns');
  expect(matchRoutes(router.routes, '/returns')?.at(-1)?.route.path).toBe('/returns/*');

  render(<MemoryRouter><AppLayout>Body</AppLayout></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Mở ứng dụng' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm ứng dụng hoặc chức năng' }), { target: { value: 'trả hàng' } });
  const nav = within(screen.getByRole('navigation', { name: 'Điều hướng chính' }));
  expect(nav.getByRole('link', { name: 'Đổi trả hàng' }).getAttribute('href')).toBe('/sales/returns');
  expect(nav.getByRole('link', { name: 'Xuất trả hàng NCC' }).getAttribute('href')).toBe('/purchases/returns');
});

it('shows inline return history, returned item count, and opens history modal on SaleDetail', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };

  render(
    <MemoryRouter initialEntries={['/sales/ord-1']}>
      <Routes>
        <Route path="/sales/:id" element={<SaleDetail />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByText('POS-999')).toBeInTheDocument();
  expect(screen.getByText('Đã trả 1/3')).toBeInTheDocument();
  expect(screen.getByText(/Lịch sử đổi \/ trả hàng \(1\)/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Lịch sử đổi trả 1' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Lịch sử đổi / trả hàng · POS-999')).toBeInTheDocument();
  expect(within(dialog).getByText('RET-888123')).toBeInTheDocument();
  expect(within(dialog).getByText('Đổi size L')).toBeInTheDocument();
  expect(within(dialog).getByRole('link', { name: /EXC-777/ })).toBeInTheDocument();
});

it('prefills receipt items on VendorReturnsPage, shows damaged stock, keeps confirmation unchecked, and opens detail modal', async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };

  render(
    <MemoryRouter initialEntries={['/purchases/returns?supplierId=sup-1&receiptId=rec-1']}>
      <Routes>
        <Route path="/purchases/returns" element={<VendorReturnsPage />} />
      </Routes>
    </MemoryRouter>,
  );

  expect(await screen.findByText(/Mặt hàng từ phiếu nhập REC-001/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '+ Thêm trả' }));

  expect(await screen.findByText(/Tồn lỗi:/)).toBeInTheDocument();
  expect(screen.getByDisplayValue('45000')).toBeInTheDocument();

  const confirmCheckbox = screen.getByLabelText(/Tôi xác nhận đã kiểm đếm hàng xuất trả/);
  expect(confirmCheckbox).not.toBeChecked();

  fireEvent.click(screen.getByRole('button', { name: /Chi tiết/ }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/VRET-1001/)).toBeInTheDocument();
});
it('retains the vendor-return request on a network retry and sends the selected source receipt', async () => {
  const create = vi.mocked(returnsApi.createVendorReturn);
  create.mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValueOnce({ returnCode: 'VRET-NEW' });
  render(<MemoryRouter initialEntries={['/purchases/returns?supplierId=sup-1&receiptId=rec-1']}><Routes><Route path="/purchases/returns" element={<VendorReturnsPage />} /></Routes></MemoryRouter>);
  await screen.findByText(/Mặt hàng từ phiếu nhập REC-001/);
  fireEvent.click(screen.getByRole('button', { name: '+ Thêm trả' }));
  await screen.findByText(/Tồn lỗi:/);
  fireEvent.click(screen.getByLabelText(/Tôi xác nhận đã kiểm đếm hàng xuất trả/));
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận Xuất trả NCC' }));
  await screen.findByText('Mất kết nối');
  const first = create.mock.calls[0][0];
  expect(first.requestId).toMatch(/^[a-f0-9-]{36}$/); expect(first.receiptId).toBe('rec-1');
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận Xuất trả NCC' }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(create.mock.calls[1][0]).toEqual(first);
});
