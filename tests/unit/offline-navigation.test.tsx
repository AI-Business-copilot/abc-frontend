import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AppLayout } from '@/components/layout/app-layout';

vi.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ profile: null, logout: vi.fn() }),
}));
vi.mock('@/hooks/use-permissions', () => ({
  usePermissions: () => ({ can: () => true, isSystemAdmin: false }),
}));
vi.mock('@/components/layout/notification-bell', () => ({ NotificationBell: () => null }));

it('keeps POS navigation without online reports or the forecast placeholder', () => {
  render(<MemoryRouter><AppLayout>Content</AppLayout></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Mở ứng dụng' }));
  const search = screen.getByRole('textbox', { name: 'Tìm ứng dụng hoặc chức năng' });
  fireEvent.change(search, { target: { value: 'Báo cáo kinh doanh' } });
  const nav = within(screen.getByRole('navigation', { name: 'Điều hướng chính' }));
  expect(nav.getByRole('link', { name: 'Báo cáo kinh doanh' })).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'Cảnh báo & ưu tiên' } });
  expect(nav.getByRole('link', { name: 'Cảnh báo & ưu tiên' })).toBeInTheDocument();
  expect(nav.queryByRole('link', { name: 'Nhận định tồn kho' })).not.toBeInTheDocument();
  expect(nav.queryByText('Báo cáo Shopee')).not.toBeInTheDocument();
  expect(nav.queryByText('BÁO CÁO BỔ SUNG')).not.toBeInTheDocument();
  expect(nav.queryByText('Dự báo hàng hóa')).not.toBeInTheDocument();
});
