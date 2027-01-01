import type { ReactNode } from 'react';
import { Link, Navigate, Routes, Route } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { AppLayout } from './app/AppLayout';
import { NAV } from './app/nav';
import { useStore } from './app/store';
import Dashboard from './pages/Dashboard';
import Pos from './pages/Pos';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import Products from './pages/Products';
import Bookings from './pages/Bookings';
import Inventory from './pages/Inventory';
import Purchases from './pages/Purchases';
import Customers from './pages/Customers';
import CustomerDetail from './pages/CustomerDetail';
import Finance from './pages/Finance';
import Reports from './pages/Reports';
import SettingsPage from './pages/SettingsPage';
import ProductDetail from './pages/ProductDetail';
import RentalHome from './pages/rental/Home';
import RentalBookings from './pages/rental/Bookings';
import RentalBookingDetail from './pages/rental/BookingDetail';
import RentalItems from './pages/rental/Items';
import RentalItemDetail from './pages/rental/ItemDetail';
import RentalMaintenance from './pages/rental/Maintenance';
import RentalReports from './pages/rental/Reports';
import RentalSettings from './pages/rental/Settings';

function Denied() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <Shield size={28} className="mx-auto text-muted" />
      <h1 className="mt-3 text-lg font-semibold">Tài khoản của bạn không có quyền mở trang này</h1>
      <p className="mt-1 text-[13.5px] text-muted">Nếu cần dùng, hãy nhờ Chủ shop cấp thêm quyền cho vai trò của bạn.</p>
    </div>
  );
}
function NoPage() {
  return <div className="px-4 py-20 text-center"><h1 className="text-lg font-semibold">Không có trang này</h1><Link className="btn btn-secondary mt-4" to="/">Về trang đầu</Link></div>;
}
/** Trang cần quyền gì tra theo bảng menu, trang con theo trang cha. */
function Guard({ page, children }: { page: string; children: ReactNode }) {
  const { allow } = useStore();
  if (NAV.find((n) => n.to === page)!.ok(allow)) return <>{children}</>;
  const first = NAV.find((n) => n.ok(allow));
  return page === '/' && first ? <Navigate to={first.to} replace /> : <Denied />;
}

export default function App({ base, onLogout }: { base: string; onLogout: () => void }) {
  return (
    <Routes>
      <Route element={<AppLayout base={base} onLogout={onLogout} />}>
        <Route path="/" element={<Guard page="/"><RentalHome /></Guard>} />
        <Route path="/rental/bookings" element={<Guard page="/rental/bookings"><RentalBookings /></Guard>} />
        <Route path="/rental/bookings/:id" element={<Guard page="/rental/bookings"><RentalBookingDetail /></Guard>} />
        <Route path="/rental/items" element={<Guard page="/rental/items"><RentalItems /></Guard>} />
        <Route path="/rental/items/:id" element={<Guard page="/rental/items"><RentalItemDetail /></Guard>} />
        <Route path="/rental/maintenance" element={<Guard page="/rental/maintenance"><RentalMaintenance /></Guard>} />
        <Route path="/rental/reports" element={<Guard page="/rental/reports"><RentalReports /></Guard>} />
        <Route path="/rental/settings" element={<Guard page="/rental/settings"><RentalSettings /></Guard>} />
        <Route path="/retail" element={<Guard page="/retail"><Dashboard /></Guard>} />
        <Route path="/pos" element={<Guard page="/pos"><Pos /></Guard>} />
        <Route path="/orders" element={<Guard page="/orders"><Orders /></Guard>} />
        <Route path="/orders/:id" element={<Guard page="/orders"><OrderDetail /></Guard>} />
        <Route path="/products" element={<Guard page="/products"><Products /></Guard>} />
        <Route path="/products/:id" element={<Guard page="/products"><ProductDetail /></Guard>} />
        <Route path="/bookings" element={<Guard page="/bookings"><Bookings /></Guard>} />
        <Route path="/inventory" element={<Guard page="/inventory"><Inventory /></Guard>} />
        <Route path="/purchases" element={<Guard page="/purchases"><Purchases /></Guard>} />
        <Route path="/customers" element={<Guard page="/customers"><Customers /></Guard>} />
        <Route path="/customers/:id" element={<Guard page="/customers"><CustomerDetail /></Guard>} />
        <Route path="/finance" element={<Guard page="/finance"><Finance /></Guard>} />
        <Route path="/reports" element={<Guard page="/reports"><Reports /></Guard>} />
        <Route path="/settings" element={<Guard page="/settings"><SettingsPage /></Guard>} />
        <Route path="*" element={<NoPage />} />
      </Route>
    </Routes>
  );
}
