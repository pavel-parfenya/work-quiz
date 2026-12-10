'use client';

import { Button, Card, Dialog, Flex, Heading, Text, VisuallyHidden } from '@radix-ui/themes';
import {
  maxCategoryLength,
  maxUploadBytes,
  normalizeCategoryName,
  validateVideoPauseInput,
} from '@work-quiz/shared';
import { useCallback, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { newAnswer, questionFormData, type QuestionDraft } from '@/lib/question-draft';
import { STEP_OPTIONS, type FieldValidation } from './form-options';
import { PreviewFrame } from './PreviewFrame';
import { QuestionAnswersSection } from './QuestionAnswersSection';
import { QuestionPromptSection } from './QuestionPromptSection';

type EditorStep = 'question' | 'answers';

interface PreviewState {
  readonly data: FormData;
  readonly duration: number;
}

export interface QuestionEditorProps {
  author: string;
  categories: readonly string[];
  mobile: boolean;
  hidden: boolean;
  questionId?: string;
  mode?: 'author' | 'admin';
  draft: QuestionDraft;
  setDraft: (updater: (current: QuestionDraft) => QuestionDraft) => void;
  onShowQuestions: () => void;
  onAuthorChange: () => void;
  onSaved: () => void;
  onClosed: () => void;
  sending: boolean;
  setSending: (sending: boolean) => void;
}

export function QuestionEditor({
  author,
  categories,
  mobile,
  hidden,
  questionId,
  mode = 'author',
  draft,
  setDraft,
  onShowQuestions,
  onAuthorChange,
  onSaved,
  onClosed,
  sending,
  setSending,
}: QuestionEditorProps) {
  const nextId = useRef(Math.max(...draft.answers.map(answer => Number(answer.id))));
  const requestPending = useRef(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [step, setStep] = useState<EditorStep>('question');
  const [error, setError] = useState('');
  const [validation, setValidation] = useState<FieldValidation | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);

  const {
    format,
    category,
    text,
    media,
    separateAnswerMedia,
    answerMedia,
    videoDurationMs,
    videoPauseAt,
    background,
    backgroundPhoto,
    answers,
    answerMode,
    referenceText,
  } = draft;
  const hasMedia = format !== 'text';
  const onQuestion = mobile && step === 'question';
  const errorFor = (id: string): string => (validation?.id === id ? validation.message : '');

  useLayoutEffect(() => {
    if (!focus || hidden) return;
    const target = document.getElementById(focus);
    target?.focus({ preventScroll: mobile });
    setFocus(null);
    if (!mobile) return;
    if (focus === 'question-title') {
      window.scrollTo(0, 0);
      return;
    }
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [focus, hidden, mobile]);

  function update(patch: Partial<QuestionDraft>): void {
    setError('');
    setValidation(null);
    setDraft(current => ({ ...current, ...patch }));
  }

  function addAnswer(): void {
    const answer = newAnswer(++nextId.current);
    update({ answers: [...answers, answer] });
    setFocus(`answer-${mobile ? 'title' : 'text'}-${answer.id}`);
  }

  function removeAnswer(index: number): void {
    const next = answers[index + 1] ?? answers[index - 1];
    update({ answers: answers.filter((_, position) => position !== index) });
    if (next) setFocus(`answer-type-${next.id}`);
  }

  function missing(id: string, message: string, section: EditorStep = 'question'): false {
    setValidation({ id, message });
    if (mobile) setStep(section);
    setFocus(mobile ? `${id}-error` : id);
    return false;
  }

  function validateQuestion(): boolean {
    const normalizedCategory = normalizeCategoryName(category);
    if (!normalizedCategory) return missing('question-category', 'Укажи категорию вопроса.');
    if (normalizedCategory.length > maxCategoryLength) {
      return missing('question-category', `Сократи название категории до ${maxCategoryLength} символов.`);
    }
    if (!hasMedia && !text.trim()) return missing('question', 'Напиши текст вопроса.');
    if (hasMedia && !media) {
      return missing(
        'question-media',
        format === 'photo' && separateAnswerMedia ? 'Прикрепи фото вопроса.' : 'Прикрепи файл вопроса.',
      );
    }
    if (format === 'photo' && separateAnswerMedia && !answerMedia) {
      return missing('question-answer-media', 'Прикрепи фото ответа.');
    }
    if (format === 'video') {
      const parsedPause = validateVideoPauseInput(videoPauseAt, videoDurationMs || undefined);
      if (!parsedPause.ok) return missing('video-pause-at', parsedPause.error);
    }
    if (background === 'photo' && !backgroundPhoto) {
      return missing('background-media', 'Прикрепи картинку для фона.');
    }
    return true;
  }

  function validateAnswers(): boolean {
    if (answerMode === 'text') {
      return Boolean(referenceText.trim()) || missing('reference-text', 'Укажи правильный ответ.', 'answers');
    }
    if (answerMode === 'photo') return true;
    for (const [index, answer] of answers.entries()) {
      if (answer.type === 'text' && !answer.value.trim()) {
        return missing(`answer-text-${answer.id}`, `Напиши текст варианта ${index + 1}.`, 'answers');
      }
      if (answer.type === 'photo' && !answer.photo) {
        return missing(`answer-photo-${answer.id}`, `Прикрепи картинку для варианта ${index + 1}.`, 'answers');
      }
    }
    if (!answers.some(answer => answer.correct) && answers[0]) {
      return missing(`answer-correct-${answers[0].id}`, 'Отметь хотя бы один правильный вариант.', 'answers');
    }
    return true;
  }

  function goTo(section: EditorStep): void {
    if (section === step || (section === 'answers' && !validateQuestion())) return;
    setValidation(null);
    setError('');
    setStep(section);
    setFocus('question-title');
  }

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (requestPending.current) return;
    if (onQuestion) {
      goTo('answers');
      return;
    }
    if (!validateQuestion() || !validateAnswers()) return;

    const data = questionFormData(draft, author);
    const fileBytes = Array.from(data.values()).reduce(
      (total, value) => total + (value instanceof File ? value.size : 0),
      0,
    );
    if (fileBytes > maxUploadBytes) {
      setError('Суммарный размер файлов превышает 25 МБ.');
      return;
    }

    requestPending.current = true;
    setSending(true);
    setError('');
    try {
      const path =
        mode === 'admin'
          ? `/admin/api/questions/${questionId}`
          : questionId
            ? `/api/questions/${questionId}`
            : '/api/questions';
      const response = await fetch(path, { method: questionId ? 'PUT' : 'POST', body: data });
      const result: unknown = await response.json().catch(() => null);
      if (response.status === 409 && !questionId) {
        onClosed();
        return;
      }
      if (response.status === 401) {
        onAuthorChange();
        return;
      }
      if (response.ok) {
        onSaved();
        return;
      }
      const message =
        typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
          ? result.error
          : 'Не удалось сохранить вопрос. Попробуй ещё раз.';
      setError(message);
    } catch {
      setError('Не удалось отправить вопрос. Проверь связь и попробуй ещё раз.');
    } finally {
      requestPending.current = false;
      setSending(false);
    }
  }

  return (
    <Dialog.Root
      open={Boolean(preview)}
      onOpenChange={open =>
        setPreview(open ? { data: questionFormData(draft, author), duration: videoDurationMs } : null)
      }
    >
      <Card asChild className="question-editor">
        <form
          id="question-form"
          hidden={hidden}
          noValidate
          onSubmit={send}
          onKeyDown={
            mobile
              ? event => {
                  if (
                    event.key !== 'Enter' ||
                    event.nativeEvent.isComposing ||
                    !(event.target instanceof HTMLElement) ||
                    !event.target.matches('.rt-TextFieldInput')
                  ) {
                    return;
                  }
                  event.preventDefault();
                  event.target.blur();
                }
              : undefined
          }
        >
          <Heading as="h2" size="6" id="question-title" tabIndex={-1}>
            {mobile && step === 'answers'
              ? 'Ответы'
              : questionId
                ? 'Редактировать вопрос'
                : 'Твой вопрос'}
          </Heading>
          <div className="question-author">
            <Text size="2" color="gray">
              Автор — <strong>{author || 'Не указан'}</strong>
            </Text>
            <Flex wrap="wrap" gap="2" className="question-author-actions">
              {mode === 'author' && !questionId && (
                <Button
                  type="button"
                  size="1"
                  variant="ghost"
                  color="gray"
                  radius="large"
                  onClick={onAuthorChange}
                  disabled={sending}
                >
                  Сменить никнейм
                </Button>
              )}
              <Button
                type="button"
                size="1"
                variant="surface"
                color="gray"
                radius="large"
                onClick={onShowQuestions}
                disabled={sending}
              >
                {questionId ? 'Отменить редактирование' : 'Мои вопросы'}
              </Button>
            </Flex>
          </div>
          {mobile && (
            <nav className="question-steps" aria-label="Шаги заполнения вопроса">
              {STEP_OPTIONS.map(([id, label], index) => (
                <button
                  key={id}
                  type="button"
                  aria-controls={`editor-${id}`}
                  aria-current={step === id ? 'step' : undefined}
                  disabled={sending}
                  onClick={() => goTo(id)}
                >
                  <span aria-hidden="true">{index + 1}</span> {label}
                </button>
              ))}
            </nav>
          )}
          <div className="form-content" role="region" aria-label="Поля вопроса" tabIndex={mobile ? undefined : 0}>
            <QuestionPromptSection
              draft={draft}
              categories={categories}
              mobile={mobile}
              hidden={mobile && !onQuestion}
              errorFor={errorFor}
              onUpdate={update}
            />
            <QuestionAnswersSection
              draft={draft}
              mobile={mobile}
              hidden={onQuestion}
              validation={validation}
              errorFor={errorFor}
              onUpdate={update}
              onAddAnswer={addAnswer}
              onRemoveAnswer={removeAnswer}
            />
          </div>
          <ErrorMessage id="form-error">{error}</ErrorMessage>
          {onQuestion && (
            <div className="question-form-actions question-next">
              <Button type="submit" radius="large">
                Дальше к ответам
              </Button>
            </div>
          )}
          <div className="question-form-actions" hidden={onQuestion}>
            <Dialog.Trigger>
              <Button type="button" variant="soft" radius="large" id="open-preview">
                Предпросмотр
              </Button>
            </Dialog.Trigger>
            <Button type="submit" radius="large" id="send" disabled={sending}>
              {questionId
                ? sending
                  ? 'Сохраняем…'
                  : 'Сохранить изменения'
                : sending
                  ? 'Отправляем…'
                  : 'Отправить вопрос'}
            </Button>
          </div>
        </form>
      </Card>
      {preview && (
        <Dialog.Content className="preview-dialog" aria-describedby={undefined}>
          <VisuallyHidden>
            <Dialog.Title>Предпросмотр вопроса</Dialog.Title>
          </VisuallyHidden>
          <PreviewFrame data={preview.data} duration={preview.duration} onClose={closePreview} />
        </Dialog.Content>
      )}
    </Dialog.Root>
  );
}
