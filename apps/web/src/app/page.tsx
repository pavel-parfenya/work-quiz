import type { Metadata } from 'next';
import { HomePreviewGate } from '@/components/question-form/HomePreviewGate';
import { QuestionFormPage } from '@/components/question-form/QuestionFormPage';

export const metadata: Metadata = {
  title: 'Добавить вопрос · Новогодний квиз Foundevs',
};

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolved = await searchParams;
  if (Object.hasOwn(resolved, 'preview')) {
    return <HomePreviewGate />;
  }
  return <QuestionFormPage />;
}
