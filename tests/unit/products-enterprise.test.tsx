import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import ProductsPage from '@/pages/products/products-page';
import { productsListApi } from '@/api/products-list';

const fixture = vi.hoisted(() => ({ businessId: 'shop-a' }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ profile: { user: { id: 'user' }, business: { id: fixture.businessId, name: 'Shop' } } }) }));
vi.mock('@/hooks/use-permissions', () => ({ usePermissions: () => ({ can: () => false }) }));
vi.mock('@/pages/products/catalog-header', () => ({ CatalogHeader: () => null }));
vi.mock('@/pages/products/barcode-scanner-modal', () => ({ BarcodeScannerModal: () => null, stopAllGlobalMediaStreams: vi.fn() }));
vi.mock('@/pages/products/barcode-print-modal', () => ({ BarcodePrintModal: () => null }));
vi.mock('@/pages/products/product-edit-modal', () => ({ ProductEditModal: () => null }));
vi.mock('@/pages/products/product-excel-modal', () => ({ ProductExcelModal: () => null }));
vi.mock('@/api/products-list', () => ({ productsListApi: { list: vi.fn(), delete: vi.fn() } }));

beforeEach(() => {
  fixture.businessId = 'shop-a';
  vi.mocked(productsListApi.list).mockResolvedValue({ data: {
    stats: { totalTemplates: 1, totalVariants: 1, totalCategories: 1, level1Count: 1, level2Count: 0, activePercent: 100, totalStockValue: 0, grossMarginPercent: 0, missingCategoryCount: 0, topCategories: [] },
    categories: [], items: [{ id: 'product', code: 'SERVER-MATCH', name: 'Kết quả từ máy chủ', description: null, imageUrl: null, unitOfMeasure: 'Cái', hasLotTracking: false, isActive: true, categoryId: 'child', categoryName: 'Áo', categoryPath: 'Thời trang / Áo', variantCount: 1, stockQty: 1, stockValue: 0, retailValue: 0, avgCost: 0, avgPrice: 0, skus: [] }],
    pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
  } });
});
const renderPage = () => render(<MemoryRouter><ProductsPage /></MemoryRouter>);

it('uses server matches instead of re-filtering the current result page locally', async () => {
  renderPage();
  expect(await screen.findByRole('button', { name: 'Kết quả từ máy chủ' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm sản phẩm' }), { target: { value: 'server synonym' } });
  await waitFor(() => expect(productsListApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'server synonym' })));
  expect(screen.getByRole('button', { name: 'Kết quả từ máy chủ' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Bảng danh sách/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('Tổng giá vốn tồn kho (AVCO)')).not.toBeInTheDocument();
  expect(screen.queryByText('Thêm sản phẩm mới')).not.toBeInTheDocument();
});
it('restores search after returning to the list and isolates filters across businesses', async () => {
  let view = renderPage();
  await screen.findByRole('button', { name: 'Kết quả từ máy chủ' });
  fireEvent.change(screen.getByRole('textbox', { name: 'Tìm sản phẩm' }), { target: { value: 'remember' } });
  view.unmount();
  view = renderPage();
  expect(screen.getByRole('textbox', { name: 'Tìm sản phẩm' })).toHaveValue('remember');
  fixture.businessId = 'shop-b';
  view.rerender(<MemoryRouter><ProductsPage /></MemoryRouter>);
  expect(screen.getByRole('textbox', { name: 'Tìm sản phẩm' })).toHaveValue('');
});
it('ignores malformed saved filter state', async () => {
  sessionStorage.setItem('abc:products:filters:user:shop-a', 'null');
  renderPage();
  expect(await screen.findByRole('textbox', { name: 'Tìm sản phẩm' })).toHaveValue('');
});
