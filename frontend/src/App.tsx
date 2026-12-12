import { Spin } from 'antd';
import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { useAuth } from './hooks/auth';
import LoginPage from './pages/LoginPage';

const SellPage = lazy(() => import('./pages/SellPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const StockCheckPage = lazy(() => import('./pages/StockCheckPage'));
const ShiftsPage = lazy(() => import('./pages/ShiftsPage'));
const ShiftDetailPage = lazy(() => import('./pages/ShiftDetailPage'));
const DonationsPage = lazy(() => import('./pages/DonationsPage'));
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'));
const ProductsPage = lazy(() => import('./pages/admin/ProductsPage'));
const StockSheetPage = lazy(() => import('./pages/admin/StockSheetPage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const SettingsPage = lazy(() => import('./pages/admin/SettingsPage'));
const BankPage = lazy(() => import('./pages/admin/BankPage'));
const RosterPage = lazy(() => import('./pages/admin/RosterPage'));
const AvailabilityPage = lazy(() => import('./pages/AvailabilityPage'));
const MyShiftsPage = lazy(() => import('./pages/MyShiftsPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const GuidePage = lazy(() => import('./pages/GuidePage'));

const FullSpin = () => (
  <div style={{ display: 'grid', placeItems: 'center', minHeight: '60vh' }}>
    <Spin size="large" />
  </div>
);

function RequireAuth({ children, admin }: { children: ReactNode; admin?: boolean }) {
  const { user, loading, isAdmin } = useAuth();
  if (loading) return <FullSpin />;
  if (!user) return <Navigate to="/login" replace />;
  if (admin && !isAdmin) return <Navigate to="/sell" replace />;
  return <>{children}</>;
}

export default function App() {
  const { isAdmin } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to={isAdmin ? '/dashboard' : '/sell'} replace />} />
        <Route path="/sell" element={<Suspense fallback={<FullSpin />}><SellPage /></Suspense>} />
        <Route path="/orders" element={<Suspense fallback={<FullSpin />}><OrdersPage /></Suspense>} />
        <Route path="/shifts" element={<Suspense fallback={<FullSpin />}><ShiftsPage /></Suspense>} />
        <Route path="/shifts/:id" element={<Suspense fallback={<FullSpin />}><ShiftDetailPage /></Suspense>} />
        <Route path="/stock-check" element={<Suspense fallback={<FullSpin />}><StockCheckPage /></Suspense>} />
        <Route path="/donations" element={<Suspense fallback={<FullSpin />}><DonationsPage /></Suspense>} />
        <Route path="/my-shifts" element={<Suspense fallback={<FullSpin />}><MyShiftsPage /></Suspense>} />
        <Route path="/availability" element={<Suspense fallback={<FullSpin />}><AvailabilityPage /></Suspense>} />
        <Route path="/profile" element={<Suspense fallback={<FullSpin />}><ProfilePage /></Suspense>} />
        <Route path="/huong-dan" element={<Suspense fallback={<FullSpin />}><GuidePage /></Suspense>} />
        {[
          ['/dashboard', <DashboardPage />],
          ['/admin/products', <ProductsPage />],
          ['/admin/stock-sheet', <StockSheetPage />],
          ['/admin/users', <UsersPage />],
          ['/admin/settings', <SettingsPage />],
          ['/admin/bank', <BankPage />],
          ['/admin/roster', <RosterPage />],
        ].map(([path, el]) => (
          <Route
            key={path as string}
            path={path as string}
            element={
              <RequireAuth admin>
                <Suspense fallback={<FullSpin />}>{el}</Suspense>
              </RequireAuth>
            }
          />
        ))}
      </Route>
      {/* Trang cũ đã gộp / bỏ */}
      <Route path="/inventory" element={<Navigate to="/admin/stock-sheet" replace />} />
      <Route path="/admin/bills" element={<Navigate to="/orders" replace />} />
      <Route path="/admin/warehouses" element={<Navigate to="/" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
