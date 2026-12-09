import { AlertDialog, Button, Card, Flex, Heading, Text } from '@radix-ui/themes';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { HttpError } from '../http-error.js';
import { savedQuestionDraft } from './question-draft.js';
import { ErrorMessage } from './ui.jsx';

const formats = { text: 'Текст', photo: 'Фото', video: 'Видео' };
const questionTitle = question => question.text || `Вопрос с ${question.format === 'video' ? 'видео' : 'фото'}`;

async function request(path = '', options) {
  const response = await fetch('/api/questions' + path, options);
  if (!response.ok) {
    const body = await response.json();
    throw new HttpError(body.error, response.status);
  }
  return response;
}

export function MyQuestions({ onBack, onEdit, onSignIn, notice }) {
  const [questions, setQuestions] = useState(null);
  const [error, setError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(false);
  const [reload, setReload] = useState(0);
  const heading = useRef(null);
  const deleteTrigger = useRef(null);
  const action = useRef(null);

  useLayoutEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    request('', { signal: controller.signal }).then(response => response.json()).then(questions => {
      if (!controller.signal.aborted) setQuestions(questions);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason.status === 401) onSignIn();
      else setError(reason instanceof HttpError ? reason.message : 'Не удалось загрузить список вопросов.');
    });
    return () => controller.abort();
  }, [onSignIn, reload]);
  useEffect(() => () => action.current?.abort(), []);

  async function edit(id) {
    if (pending) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setError('');
    try {
      const { signal } = controller;
      const question = await (await request(`/${id}`, { signal })).json();
      const draft = await savedQuestionDraft(question, async name => {
        const response = await request(`/${id}/media/${encodeURIComponent(name)}`, { signal });
        const bytes = await response.blob();
        return new File([bytes], name, { type: bytes.type });
      });
      if (!signal.aborted) onEdit(id, draft);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason.status === 401) onSignIn();
      else setError(reason instanceof HttpError ? reason.message : 'Не удалось открыть вопрос. Попробуй ещё раз.');
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  async function remove() {
    if (!selected || pending) return;
    const controller = new AbortController();
    action.current = controller;
    setPending(true);
    setConfirmError('');
    try {
      await request(`/${selected.id}`, { method: 'DELETE', signal: controller.signal });
      setQuestions(current => current.filter(question => question.id !== selected.id));
      setSelected(null);
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason.status === 401) onSignIn();
      else setConfirmError(reason instanceof HttpError ? reason.message : 'Не удалось удалить вопрос. Попробуй ещё раз.');
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <Card className="question-editor question-library">
      <Heading as="h2" size="6" ref={heading} id="my-questions-title" tabIndex={-1}>Мои вопросы</Heading>
      {notice && <Text size="2" color="green" role="status">{notice}</Text>}
      <ErrorMessage>{error}</ErrorMessage>
      {questions?.length ? (
        <div className="form-content">
          <ul className="question-library-list">
            {questions.map(question => (
              <li key={question.id}>
                <Text as="div" weight="bold">{questionTitle(question)}</Text>
                <Text as="div" size="2" color="gray">{formats[question.format]}</Text>
                <Flex gap="2" wrap="wrap" className="question-library-actions">
                  <Button type="button" size="2" variant="soft" radius="large" disabled={pending}
                    aria-label={`Редактировать вопрос «${questionTitle(question)}»`} onClick={() => edit(question.id)}>Редактировать</Button>
                  <Button type="button" size="2" color="red" variant="soft" radius="large" disabled={pending}
                    aria-label={`Удалить вопрос «${questionTitle(question)}»`} onClick={event => {
                      deleteTrigger.current = event.currentTarget;
                      setConfirmError('');
                      setSelected(question);
                    }}>Удалить</Button>
                </Flex>
              </li>
            ))}
          </ul>
        </div>
      ) : !error && <Text size="2" color="gray" role="status">{questions ? 'Здесь появятся добавленные тобой вопросы.' : 'Загружаем вопросы…'}</Text>}
      <Flex gap="2" wrap="wrap" className="question-library-actions">
        <Button type="button" variant="surface" color="gray" radius="large" disabled={pending && Boolean(selected)}
          onClick={onBack}>К форме вопроса</Button>
        {error && !questions && <Button type="button" variant="soft" radius="large" onClick={() => {
          setError('');
          setReload(number => number + 1);
        }}>Попробовать ещё раз</Button>}
      </Flex>
      <AlertDialog.Root open={Boolean(selected)} onOpenChange={open => { if (!open && !pending) setSelected(null); }}>
        <AlertDialog.Content className="question-delete" onCloseAutoFocus={event => {
          event.preventDefault();
          (deleteTrigger.current?.isConnected ? deleteTrigger.current : heading.current)?.focus();
        }}>
          <AlertDialog.Title>Удалить вопрос?</AlertDialog.Title>
          <AlertDialog.Description size="2">{selected && questionTitle(selected)}</AlertDialog.Description>
          <ErrorMessage>{confirmError}</ErrorMessage>
          <Flex gap="2" mt="4" justify="end" wrap="wrap">
            <AlertDialog.Cancel><Button type="button" variant="soft" color="gray" disabled={pending}>Отмена</Button></AlertDialog.Cancel>
            <Button type="button" color="red" onClick={remove} disabled={pending}>{pending ? 'Удаляем…' : 'Удалить вопрос'}</Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </Card>
  );
}
