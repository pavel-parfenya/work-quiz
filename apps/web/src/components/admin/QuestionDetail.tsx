'use client';

import { Badge, Button, Card, Heading, Switch, Text } from '@radix-ui/themes';
import {
  backgroundLabels,
  defaultQuestionCategory,
  formatVideoTimestamp,
  questionFormatLabels,
  type PublicQuestion,
} from '@work-quiz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { ApiError } from '@/lib/api-client';
import { savedQuestionDraft, type QuestionDraft } from '@/lib/question-draft';
import { AdminQuestionEditor } from './AdminQuestionEditor';
import { QuestionDate } from './QuestionDate';

function adminQuestionTitle(question: PublicQuestion): string {
  return question.text || (question.format === 'video' ? 'Видеовопрос' : 'Фотовопрос');
}

function clearEditQueryParam(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('edit')) return;
  url.searchParams.delete('edit');
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

export interface QuestionDetailProps {
  question: PublicQuestion;
  initialEdit?: boolean;
  onReload: () => Promise<void>;
  onSessionExpired: () => void;
}

export function QuestionDetail({
  question,
  initialEdit = false,
  onReload,
  onSessionExpired,
}: QuestionDetailProps) {
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [editingDraft, setEditingDraft] = useState<QuestionDraft | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [notice, setNotice] = useState('');
  const editAbort = useRef<AbortController | null>(null);
  const autoOpened = useRef(false);

  const attachment = useCallback(
    (filename: string): string =>
      `/admin/api/questions/${question.id}/media/${encodeURIComponent(filename)}`,
    [question.id],
  );

  const startEditing = useCallback(async () => {
    editAbort.current?.abort();
    const controller = new AbortController();
    editAbort.current = controller;
    setLoadingEdit(true);
    setEditError('');
    setNotice('');
    try {
      const draft = await savedQuestionDraft(question, async filename => {
        const response = await fetch(attachment(filename), { signal: controller.signal });
        if (response.status === 401) {
          throw new ApiError('Требуется вход администратора.', 401);
        }
        if (!response.ok) {
          throw new ApiError('Не удалось загрузить вложение вопроса.', response.status);
        }
        const bytes = await response.blob();
        return new File([bytes], filename, { type: bytes.type });
      });
      if (!controller.signal.aborted) {
        setEditingDraft(draft);
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) {
        onSessionExpired();
        return;
      }
      setEditError(
        reason instanceof Error && reason.message
          ? reason.message
          : 'Не удалось открыть вопрос для редактирования.',
      );
    } finally {
      if (!controller.signal.aborted) setLoadingEdit(false);
    }
  }, [attachment, onSessionExpired, question]);

  useEffect(() => () => editAbort.current?.abort(), []);

  useEffect(() => {
    if (!initialEdit || autoOpened.current) return;
    autoOpened.current = true;
    void startEditing();
  }, [initialEdit, startEditing]);

  function cancelEditing(): void {
    setEditingDraft(null);
    clearEditQueryParam();
  }

  async function handleSaved(): Promise<void> {
    setEditingDraft(null);
    clearEditQueryParam();
    await onReload();
    setNotice('Изменения сохранены.');
  }

  const { openAnswer } = question;
  const hasRevealableOpenAnswer = Boolean(openAnswer?.text || openAnswer?.photo || question.answerMedia);

  if (editingDraft) {
    return (
      <>
        <a className="admin-back" href="/admin">
          ← Все вопросы
        </a>
        <AdminQuestionEditor
          questionId={question.id}
          author={question.author ?? ''}
          initialDraft={editingDraft}
          onCancel={cancelEditing}
          onSaved={() => {
            void handleSaved();
          }}
          onSessionExpired={onSessionExpired}
        />
      </>
    );
  }

  return (
    <>
      <a className="admin-back" href="/admin">
        ← Все вопросы
      </a>
      <Card className="panel admin-detail">
        <div className="admin-detail-header">
          <Heading as="h1" size="7">
            {adminQuestionTitle(question)}
          </Heading>
          <Button
            type="button"
            variant="soft"
            radius="large"
            disabled={loadingEdit}
            onClick={() => {
              void startEditing();
            }}
          >
            {loadingEdit ? 'Открываем…' : 'Редактировать'}
          </Button>
        </div>
        {notice && (
          <Text as="p" size="2" m="0" className="admin-reset-notice" role="status">
            {notice}
          </Text>
        )}
        <ErrorMessage>{editError}</ErrorMessage>
        <dl className="admin-question-meta">
          <div>
            <dt>Категория</dt>
            <dd>{question.category || defaultQuestionCategory}</dd>
          </div>
          <div>
            <dt>Формат</dt>
            <dd>{questionFormatLabels[question.format]}</dd>
          </div>
          {question.author && (
            <div>
              <dt>Автор</dt>
              <dd>{question.author}</dd>
            </div>
          )}
          <div>
            <dt>Добавлен</dt>
            <dd>
              <QuestionDate submittedAt={question.submittedAt} />
            </dd>
          </div>
          <div>
            <dt>Фон</dt>
            <dd>{backgroundLabels[question.background ?? 'grid']}</dd>
          </div>
          {question.format === 'photo' && question.answerMedia && (
            <div>
              <dt>Фото ответа</dt>
              <dd>Отдельное</dd>
            </div>
          )}
          {question.format === 'video' && question.videoPauseAtMs != null && (
            <div>
              <dt>Пауза до ответа</dt>
              <dd>{formatVideoTimestamp(question.videoPauseAtMs)}</dd>
            </div>
          )}
        </dl>
        {question.media &&
          (question.format === 'video' ? (
            <video
              src={attachment(question.media)}
              controls
              playsInline
              preload="metadata"
              aria-label="Видео вопроса"
            />
          ) : (
            <img src={attachment(question.media)} alt="Фото вопроса" />
          ))}
        {question.backgroundPhoto && (
          <img src={attachment(question.backgroundPhoto)} alt="Фото фона вопроса" />
        )}
        <section className="admin-answers">
          <div className="admin-answers-header">
            <Heading as="h2" size="5">
              {openAnswer ? 'Свободный ответ' : 'Варианты ответа'}
            </Heading>
            {(!openAnswer || hasRevealableOpenAnswer) && (
              <label className="admin-answer-toggle" htmlFor="admin-show-correct">
                <Text as="span" size="2" color="gray">
                  Показывать правильный ответ
                </Text>
                <Switch
                  id="admin-show-correct"
                  size="2"
                  checked={showCorrectAnswer}
                  onCheckedChange={setShowCorrectAnswer}
                />
              </label>
            )}
          </div>
          {question.answerMedia && showCorrectAnswer && (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">
                Фото ответа
              </Text>
              <img src={attachment(question.answerMedia)} alt="Фото ответа" />
            </div>
          )}
          {openAnswer ? (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">
                {openAnswer.type === 'text' ? 'Правильный ответ' : 'Ответ фотографией'}
              </Text>
              {showCorrectAnswer ? (
                <>
                  {openAnswer.text && (
                    <Text as="p" m="0">
                      {openAnswer.text}
                    </Text>
                  )}
                  {openAnswer.photo && (
                    <img src={attachment(openAnswer.photo)} alt="Фото правильного ответа" />
                  )}
                </>
              ) : (
                hasRevealableOpenAnswer && (
                  <Text as="p" m="0" color="gray">
                    Правильный ответ скрыт. Включи переключатель выше, чтобы посмотреть.
                  </Text>
                )
              )}
            </div>
          ) : (
            <ol>
              {question.answers.map(({ text, photo, correct }, index) => (
                <li className="admin-answer" key={index}>
                  <div className="admin-answer-content">
                    {photo ? <img src={attachment(photo)} alt={`Вариант ${index + 1}`} /> : text}
                    {showCorrectAnswer && correct && (
                      <Badge color="green" radius="full">
                        Верный ответ
                      </Badge>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </Card>
    </>
  );
}
