import type { Metadata } from 'next';
import { AdminPageClient } from '@/components/admin/AdminPageClient';

export const metadata: Metadata = {
  title: 'Кабинет администратора · Новогодний квиз Foundevs',
};

export default function AdminPage() {
  return <AdminPageClient />;
}
