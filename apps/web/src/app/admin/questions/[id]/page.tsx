import type { Metadata } from 'next';
import { AdminPageClient } from '@/components/admin/AdminPageClient';

export const metadata: Metadata = {
  title: 'Кабинет администратора · Новогодний квиз Foundevs',
};

interface AdminQuestionPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string | string[] }>;
}

export default async function AdminQuestionPage({ params, searchParams }: AdminQuestionPageProps) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const initialEdit = query.edit === '1';
  return <AdminPageClient questionId={id} initialEdit={initialEdit} />;
}
