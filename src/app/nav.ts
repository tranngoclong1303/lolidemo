import { BarChart3, CalendarDays, LayoutDashboard, Package, ScanLine, Settings, Shirt, ShoppingBag, SlidersHorizontal, Store, Truck, Users, Wallet, Warehouse, WashingMachine } from 'lucide-react';

type Allow = (module: string, action: string) => boolean;
/** Mỗi trang cần quyền gì. Thanh menu và đường dẫn dùng chung bảng này; server vẫn tự kiểm tra từng thao tác. */
export const NAV = [
  { to: '/', label: 'Tổng quan cho thuê', icon: LayoutDashboard, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'view') },
  { to: '/rental/bookings', label: 'Booking & lịch', icon: CalendarDays, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'view') },
  { to: '/rental/items', label: 'Món đồ cho thuê', icon: Shirt, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'view') },
  { to: '/rental/maintenance', label: 'Giặt là & sửa chữa', icon: WashingMachine, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'view') },
  { to: '/rental/reports', label: 'Báo cáo cho thuê', icon: BarChart3, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'view') && (a('reports', 'view') || a('rental', 'view_cost')) },
  { to: '/rental/settings', label: 'Giá, cọc & phí', icon: SlidersHorizontal, group: 'Cho thuê', ok: (a: Allow) => a('rental', 'manage') },
  { to: '/customers', label: 'Khách hàng', icon: Users, group: 'Khách & tiền', ok: (a: Allow) => a('customers', 'view') },
  { to: '/finance', label: 'Thu chi & Công nợ', icon: Wallet, group: 'Khách & tiền', ok: (a: Allow) => a('finance', 'view') },
  { to: '/retail', label: 'Tổng quan bán lẻ', icon: Store, group: 'Bán lẻ', ok: (a: Allow) => a('dashboard', 'view') && a('reports', 'view') },
  { to: '/pos', label: 'Bán hàng (POS)', icon: ScanLine, group: 'Bán lẻ', ok: (a: Allow) => a('pos', 'create') },
  { to: '/orders', label: 'Đơn hàng', icon: ShoppingBag, group: 'Bán lẻ', ok: (a: Allow) => a('orders', 'view') },
  { to: '/products', label: 'Sản phẩm', icon: Package, group: 'Bán lẻ', ok: (a: Allow) => a('products', 'view') },
  { to: '/inventory', label: 'Kho', icon: Warehouse, group: 'Bán lẻ', ok: (a: Allow) => a('inventory', 'view') },
  { to: '/purchases', label: 'Mua hàng & NCC', icon: Truck, group: 'Bán lẻ', ok: (a: Allow) => a('purchases', 'view') },
  { to: '/bookings', label: 'Lịch đặt bán lẻ', icon: CalendarDays, group: 'Bán lẻ', ok: (a: Allow) => a('bookings', 'view') },
  { to: '/reports', label: 'Báo cáo bán lẻ', icon: BarChart3, group: 'Bán lẻ', ok: (a: Allow) => a('reports', 'view') },
  { to: '/settings', label: 'Quản trị', icon: Settings, group: 'Hệ thống', ok: (a: Allow) => a('admin', 'view') },
];
export const GROUPS = ['Cho thuê', 'Khách & tiền', 'Bán lẻ', 'Hệ thống'];
