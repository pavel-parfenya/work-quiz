import type { Metadata } from 'next';
import { AdminPageClient } from '@/components/admin/AdminPageClient';

export const metadata: Metadata = {
  title: 'Кабинет администратора · Новогодний квиз Foundevs',
};

interface AdminQuestionPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminQuestionPage({ params }: AdminQuestionPageProps) {
  const { id } = await params;
  return <AdminPageClient questionId={id} />;
}
