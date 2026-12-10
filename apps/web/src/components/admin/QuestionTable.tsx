'use client';

import { AlertDialog, Button, Card, Flex, Heading, Text } from '@radix-ui/themes';
import {
  defaultQuestionCategory,
  questionFormatLabels,
  type PublicQuestion,
} from '@work-quiz/shared';
import { useRef, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { CategoryManager } from './CategoryManager';
import { OrganizerCodeSetting } from './OrganizerCodeSetting';
import { QuestionDate } from './QuestionDate';
import { QuizActivation } from './QuizActivation';
import { QuizReset, type ResetRequestPayload } from './QuizReset';

function adminQuestionTitle(question: PublicQuestion): string {
  return question.text || (question.format === 'video' ? 'Видеовопрос' : 'Фотовопрос');
}

export interface QuestionTableProps {
  questions: readonly PublicQuestion[];
  remove: (id: string) => Promise<void>;
  reset: (body: ResetRequestPayload) => Promise<void>;
  onSessionExpired: () => void;
}

export function QuestionTable({
  questions,
  remove,
  reset,
  onSessionExpired,
}: QuestionTableProps) {
  const [selected, setSelected] = useState<PublicQuestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);

  async function confirm(): Promise<void> {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      await remove(selected.id);
      setSelected(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось удалить вопрос.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-toolbar">
        <Heading as="h1" size="7" ref={heading} tabIndex={-1}>
          Вопросы квиза
        </Heading>
        <QuizReset reset={reset} />
      </div>
      <QuizActivation onSessionExpired={onSessionExpired} />
      <OrganizerCodeSetting onSessionExpired={onSessionExpired} />
      <CategoryManager onSessionExpired={onSessionExpired} />
      <Card className="panel admin-table-panel">
        {questions.length ? (
          <table className="admin-questions" aria-label="Список вопросов">
            <thead>
              <tr>
                <th scope="col">Вопрос</th>
                <th scope="col">Категория</th>
                <th scope="col">Формат</th>
                <th scope="col" className="admin-metadata">
                  Автор
                </th>
                <th scope="col" className="admin-metadata">
                  Добавлен
                </th>
                <th scope="col">Действие</th>
              </tr>
            </thead>
            <tbody>
              {questions.map(question => (
                <tr key={question.id}>
                  <th scope="row">
                    <a href={`/admin/questions/${question.id}`}>{adminQuestionTitle(question)}</a>
                  </th>
                  <td>{question.category || defaultQuestionCategory}</td>
                  <td>{questionFormatLabels[question.format]}</td>
                  <td className="admin-metadata">{question.author || '—'}</td>
                  <td className="admin-metadata">
                    <QuestionDate submittedAt={question.submittedAt} />
                  </td>
                  <td>
                    <Flex gap="2" justify="end" align="center" className="admin-row-actions">
                      <Button asChild size="1" variant="soft" radius="large">
                        <a href={`/admin/questions/${question.id}?edit=1`}>Редактировать</a>
                      </Button>
                      <Button
                        type="button"
                        size="1"
                        variant="ghost"
                        color="red"
                        radius="large"
                        aria-label={`Удалить вопрос «${adminQuestionTitle(question)}»`}
                        onClick={event => {
                          trigger.current = event.currentTarget;
                          setError('');
                          setSelected(question);
                        }}
                      >
                        Удалить
                      </Button>
                    </Flex>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Text as="p" color="gray" m="0" className="admin-empty">
            Вопросов пока нет.
          </Text>
        )}
      </Card>
      <AlertDialog.Root
        open={Boolean(selected)}
        onOpenChange={open => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <AlertDialog.Content
          className="admin-delete"
          onCloseAutoFocus={event => {
            event.preventDefault();
            (trigger.current?.isConnected ? trigger.current : heading.current)?.focus();
          }}
        >
          <AlertDialog.Title>Удалить вопрос?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            {selected && adminQuestionTitle(selected)}
          </AlertDialog.Description>
          <ErrorMessage>{error}</ErrorMessage>
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel>
              <Button type="button" variant="soft" color="gray" disabled={busy}>
                Отмена
              </Button>
            </AlertDialog.Cancel>
            <Button
              type="button"
              color="red"
              onClick={() => {
                void confirm();
              }}
              disabled={busy}
            >
              {busy ? 'Удаляем…' : 'Удалить вопрос'}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </>
  );
}
