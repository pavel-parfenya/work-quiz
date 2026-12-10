'use client';

import { Button, Text } from '@radix-ui/themes';
import type { PublicQuestion } from '@work-quiz/shared';
import { useCallback, useEffect, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { Header } from '@/components/common/Header';
import { useViewportWatcher } from '@/hooks/use-viewport-watcher';
import { adminRequest, ApiError } from '@/lib/api-client';
import { AdminLogin, type AdminCredentials } from './AdminLogin';
import { QuestionDetail } from './QuestionDetail';
import { QuestionTable } from './QuestionTable';
import type { ResetRequestPayload } from './QuizReset';

type AdminScreenState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'login' }
  | { readonly kind: 'error'; readonly message: string; readonly authorized: boolean }
  | { readonly kind: 'list'; readonly questions: PublicQuestion[] }
  | { readonly kind: 'detail'; readonly question: PublicQuestion };

export interface AdminPageClientProps {
  questionId?: string;
  initialEdit?: boolean;
}

export function AdminPageClient({ questionId, initialEdit = false }: AdminPageClientProps) {
  useViewportWatcher('admin-page', false);
  const [screen, setScreen] = useState<AdminScreenState>({ kind: 'loading' });
  const [logoutError, setLogoutError] = useState('');
  const onSessionExpired = useCallback(() => setScreen({ kind: 'login' }), []);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        if (questionId) {
          const question = await adminRequest<PublicQuestion>(`/questions/${questionId}`, {
            signal,
          });
          setScreen({ kind: 'detail', question });
          return;
        }
        const questions = await adminRequest<PublicQuestion[]>('/questions', { signal });
        setScreen({ kind: 'list', questions });
      } catch (reason) {
        if (signal?.aborted) return;
        if (reason instanceof ApiError && reason.status === 401) {
          setScreen({ kind: 'login' });
          return;
        }
        setScreen({
          kind: 'error',
          message: reason instanceof Error ? reason.message : 'Не удалось загрузить данные.',
          authorized: reason instanceof ApiError && reason.status === 404,
        });
      }
    },
    [questionId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function signIn(credentials: AdminCredentials): Promise<void> {
    await adminRequest<{ ok: boolean }>('/session', { method: 'POST', body: credentials });
    await load();
  }

  async function signOut(): Promise<void> {
    try {
      await adminRequest<{ ok: boolean }>('/session', { method: 'DELETE' });
      setScreen({ kind: 'login' });
      setLogoutError('');
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setScreen({ kind: 'login' });
        return;
      }
      setLogoutError(reason instanceof Error ? reason.message : 'Не удалось выйти.');
    }
  }

  async function remove(id: string): Promise<void> {
    try {
      await adminRequest<{ ok: boolean }>(`/questions/${id}`, { method: 'DELETE' });
      setScreen(current =>
        current.kind === 'list'
          ? { kind: 'list', questions: current.questions.filter(question => question.id !== id) }
          : current,
      );
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        setScreen({ kind: 'login' });
        return;
      }
      throw reason;
    }
  }

  async function reset(body: ResetRequestPayload): Promise<void> {
    try {
      await adminRequest<{ ok: boolean }>('/game/reset', { method: 'POST', body });
      await load();
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) setScreen({ kind: 'login' });
      throw reason;
    }
  }

  const canSignOut =
    screen.kind === 'list' ||
    screen.kind === 'detail' ||
    (screen.kind === 'error' && screen.authorized);

  return (
    <>
      <Header>
        {canSignOut && (
          <Button
            type="button"
            variant="soft"
            radius="large"
            onClick={() => {
              void signOut();
            }}
          >
            Выйти
          </Button>
        )}
      </Header>
      <main className="admin-main">
        <ErrorMessage>{logoutError}</ErrorMessage>
        {screen.kind === 'loading' && <Text role="status">Открываем кабинет…</Text>}
        {screen.kind === 'login' && <AdminLogin onLogin={signIn} />}
        {screen.kind === 'error' && (
          <>
            <a className="admin-back" href="/admin">
              ← Все вопросы
            </a>
            <ErrorMessage>{screen.message}</ErrorMessage>
          </>
        )}
        {screen.kind === 'detail' && (
          <QuestionDetail
            question={screen.question}
            initialEdit={initialEdit}
            onReload={load}
            onSessionExpired={onSessionExpired}
          />
        )}
        {screen.kind === 'list' && (
          <QuestionTable
            questions={screen.questions}
            remove={remove}
            reset={reset}
            onSessionExpired={onSessionExpired}
          />
        )}
      </main>
    </>
  );
}
