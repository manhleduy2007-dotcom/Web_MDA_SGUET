import { useAuth } from '../hooks/auth';
import AdminOrdersPage from './admin/AdminOrdersPage';
import MySalesPage from './MySalesPage';

export default function OrdersPage() {
  const { isAdmin } = useAuth();
  // Nhân sự: lịch sử các ca mình trực. Admin: đơn hàng + bill chuyển khoản theo ngày / ca
  return isAdmin ? <AdminOrdersPage /> : <MySalesPage />;
}
