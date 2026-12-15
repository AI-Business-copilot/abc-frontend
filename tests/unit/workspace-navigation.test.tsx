import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { AppLayout } from '@/components/layout/app-layout';
import { currentModule, mayNavigate, workspaceModules } from '@/components/layout/workspace-navigation';
import type { AuthProfile } from '@/types/auth.types';

const fixture = vi.hoisted(() => ({ profile: null as AuthProfile | null, logout: vi.fn() }));
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => fixture }));
vi.mock('@/components/layout/notification-bell', () => ({ NotificationBell: () => null }));
beforeEach(() => {
  fixture.profile = { user: { id: 'staff', fullName: 'Nhân viên', email: 'test@example.invalid', emailVerified: true }, business: { id: 'shop', name: 'Kiểm thử', status: 'ACTIVE', membershipStatus: 'ACTIVE', role: 'STAFF' }, permissions: ['products.read', 'inventory.lot.read'], platformRoles: [], canManageSystemAdmins: false, onboardingRequired: false };
});

function openLauncher(path = '/products') {
  render(<MemoryRouter initialEntries={[path]}><AppLayout>Content</AppLayout></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Mở ứng dụng' }));
  return within(screen.getByRole('dialog', { name: 'Ứng dụng' }));
}
it('shows granted modules and hides sales, purchase finance, payroll and platform entries', () => {
  const dialog = openLauncher();
  expect(dialog.getByRole('link', { name: /Sản phẩm/ })).toBeInTheDocument();
  expect(dialog.queryByRole('link', { name: /Mua hàng/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole('link', { name: /Bán hàng/ })).not.toBeInTheDocument();
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'lương' } });
  expect(dialog.getByRole('status')).toHaveTextContent('Không tìm thấy');
});
it('keeps expired-lot access and narrower staff terminology without analytics permission', () => {
  const dialog = openLauncher();
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: 'hết hạn' } });
  expect(dialog.getByRole('link', { name: 'Lô hết hạn cần xử lý' })).toHaveAttribute('href', '/app/today');
  expect(dialog.queryByRole('link', { name: 'Cảnh báo & ưu tiên' })).not.toBeInTheDocument();
});
it('closes the launcher when the selected module is already the current route', () => {
  const dialog = openLauncher('/products');
  fireEvent.click(dialog.getByRole('link', { name: /Sản phẩm/ }));
  expect(screen.queryByRole('dialog', { name: 'Ứng dụng' })).not.toBeInTheDocument();
});
it('separates platform-only accounts from business modules', () => {
  fixture.profile!.business = null;
  fixture.profile!.platformRoles = [{ code: 'SYSTEM_ADMIN', displayName: 'Admin' }];
  fixture.profile!.permissions = ['platform.users.manage'];
  const dialog = openLauncher('/app/admin/users');
  expect(dialog.getByRole('link', { name: /Quản trị hệ thống/ })).toBeInTheDocument();
  expect(dialog.queryByRole('link', { name: /Nhân sự/ })).not.toBeInTheDocument();
  expect(dialog.queryByRole('link', { name: /Tổng quan/ })).not.toBeInTheDocument();
});
it('requires both permissions for purchasing and explicit ownership for bank settings', () => {
  expect(mayNavigate({ to: '/purchases', label: '', all: ['inventory.read', 'finance.read'] }, (p) => p === 'inventory.read', false)).toBe(false);
  expect(mayNavigate({ to: '/bank', label: '', ownerOnly: true }, () => true, false)).toBe(false);
  expect(mayNavigate({ to: '/bank', label: '', ownerOnly: true }, () => false, true)).toBe(true);
});
it.each([['/products/new/variants', 'products'], ['/inventory/audit/123/count', 'inventory'], ['/app/business/roles', 'business'], ['/purchases/returns', 'purchases'], ['/sales/123', 'sales']])('identifies record and create route %s', (pathname, id) => {
  expect(currentModule(workspaceModules, pathname)?.id).toBe(id);
});
