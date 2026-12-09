import { AlertDialog, Badge, Button, Card, Flex, Heading, RadioCards, Switch, Text, TextField } from '@radix-ui/themes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HttpError } from '../http-error.js';
import { ErrorMessage, Header } from './ui.jsx';

const formats = { text: 'Текст', photo: 'Фото', video: 'Видео' };
const backgrounds = { grid: 'Клетка', lilac: 'Лиловый', graphite: 'Графит', photo: 'Своё фото' };
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });
const questionTitle = question => question.text || (question.format === 'video' ? 'Видеовопрос' : 'Фотовопрос');
const questionApi = id => `/questions/${id}`;

async function adminRequest(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch('/admin/api' + path, {
    method, signal,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const payload = await response.json();
  if (!response.ok) throw new HttpError(payload.error, response.status);
  return payload;
}

function AdminLogin({ onLogin }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await onLogin({ username: form.get('username'), password: form.get('password') });
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card asChild className="panel admin-login">
      <form onSubmit={submit}>
        <Heading as="h1" size="6">Вход в кабинет</Heading>
        <div className="admin-login-field">
          <Text as="label" htmlFor="admin-username" size="2" weight="medium">Логин</Text>
          <TextField.Root id="admin-username" name="username" radius="large" autoComplete="username" autoCapitalize="none" maxLength={256} required />
        </div>
        <div className="admin-login-field">
          <Text as="label" htmlFor="admin-password" size="2" weight="medium">Пароль</Text>
          <TextField.Root id="admin-password" name="password" radius="large" type="password" autoComplete="current-password" maxLength={256} required />
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        <Button type="submit" radius="large" disabled={busy}>{busy ? 'Входим…' : 'Войти'}</Button>
      </form>
    </Card>
  );
}

function QuestionDate({ submittedAt }) {
  return <time dateTime={submittedAt}>{dateFormat.format(new Date(submittedAt))}</time>;
}

function QuizActivation({ onSessionExpired }) {
  const [active, setActive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async signal => {
    setError('');
    try {
      const { active } = await adminRequest('/activation', { signal });
      if (!signal?.aborted) setActive(active);
    } catch (reason) {
      if (signal?.aborted) return;
      if (reason.status === 401) onSessionExpired();
      else setError(reason.message || 'Не удалось проверить доступность игры.');
    }
  }, [onSessionExpired]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function change(next) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { active } = await adminRequest('/activation', { method: 'PUT', body: { active: next } });
      setActive(active);
    } catch (reason) {
      if (reason.status === 401) onSessionExpired();
      else setError(reason.message || 'Не удалось изменить доступность игры.');
    } finally {
      setBusy(false);
    }
  }

  let description = active ? 'Открыты лобби и общий экран.' : 'Открыт сбор вопросов.';
  if (active === null) description = error ? '' : 'Проверяем доступность игры…';
  if (busy) description = 'Сохраняем…';

  return (
    <Card className="panel admin-activation">
      <label className="admin-activation-control" htmlFor="admin-activation">
        <span>
          <Text as="span" id="admin-activation-label" size="3" weight="bold">Активировать игру</Text>
          <Text as="span" id="admin-activation-status" className="admin-activation-status" size="2" color="gray" role="status">{description}</Text>
        </span>
        <Switch id="admin-activation" aria-labelledby="admin-activation-label" aria-describedby="admin-activation-status"
          size="3" checked={active === true} onCheckedChange={change} disabled={active === null || busy} />
      </label>
      <ErrorMessage>{error}</ErrorMessage>
      {active === null && error && <Button type="button" size="2" variant="soft" onClick={() => load()}>Повторить</Button>}
    </Card>
  );
}

function QuizReset({ reset }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('restart');
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    adminRequest('/activation').then(({ sessionId }) => {
      if (active) setSession({ sessionId });
    }).catch(() => {
      if (active) setError('Не удалось проверить состояние игры. Открой сброс ещё раз.');
    });
    return () => { active = false; };
  }, [open]);

  async function confirm() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      await reset({ ...session, mode });
      setNotice(mode === 'clear' ? 'Квиз сброшен, вопросы удалены.' : 'Квиз сброшен. Лобби очищено.');
      setOpen(false);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AlertDialog.Root open={open} onOpenChange={next => {
        if (busy) return;
        if (next) {
          setMode('restart');
          setSession(null);
          setError('');
          setNotice('');
        }
        setOpen(next);
      }}>
        <AlertDialog.Trigger><Button type="button" variant="surface" color="gray" radius="large">Сбросить квиз</Button></AlertDialog.Trigger>
        <AlertDialog.Content className="admin-reset">
          <AlertDialog.Title>Сбросить квиз?</AlertDialog.Title>
          <AlertDialog.Description size="2">Игроки, ответы и счёт сбросятся.</AlertDialog.Description>
          <RadioCards.Root columns="1" gap="2" my="3" value={mode} onValueChange={setMode} disabled={busy} aria-label="Вариант сброса">
            <RadioCards.Item value="restart">
              <Flex direction="column" gap="1">
                <Text weight="bold">Начать заново</Text>
                <Text size="2" color="gray">Использовать текущие вопросы в новой игре.</Text>
              </Flex>
            </RadioCards.Item>
            <RadioCards.Item value="clear">
              <Flex direction="column" gap="1">
                <Text weight="bold">Полный сброс</Text>
                <Text size="2" color="gray">Удалить все вопросы вместе с вложениями.</Text>
              </Flex>
            </RadioCards.Item>
          </RadioCards.Root>
          <ErrorMessage>{error}</ErrorMessage>
          {!session && !error && <Text as="p" size="2" color="gray" role="status">Проверяем состояние игры…</Text>}
          <Flex gap="2" mt="4" justify="end" wrap="wrap">
            <AlertDialog.Cancel><Button type="button" variant="soft" color="gray" disabled={busy}>Отмена</Button></AlertDialog.Cancel>
            <Button type="button" color={mode === 'clear' ? 'red' : undefined} onClick={confirm} disabled={!session || busy}>
              {busy ? 'Сбрасываем…' : mode === 'clear' ? 'Удалить и начать заново' : 'Начать заново'}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
      {notice && <Text as="p" className="admin-reset-notice" m="0" size="2" color="green" role="status">{notice}</Text>}
    </>
  );
}

function QuestionTable({ questions, remove, reset, onSessionExpired }) {
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const trigger = useRef(null);
  const heading = useRef(null);

  async function confirm() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      await remove(selected.id);
      setSelected(null);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="admin-toolbar">
        <Heading as="h1" size="7" ref={heading} tabIndex={-1}>Вопросы квиза</Heading>
        <QuizReset reset={reset} />
      </div>
      <QuizActivation onSessionExpired={onSessionExpired} />
      <Card className="panel admin-table-panel">
        {questions.length ? (
          <table className="admin-questions" aria-label="Список вопросов">
            <thead>
              <tr>
                <th scope="col">Вопрос</th>
                <th scope="col">Формат</th>
                <th scope="col" className="admin-metadata">Автор</th>
                <th scope="col" className="admin-metadata">Добавлен</th>
                <th scope="col">Действие</th>
              </tr>
            </thead>
            <tbody>
              {questions.map(question => (
                <tr key={question.id}>
                  <th scope="row"><a href={`/admin/questions/${question.id}`}>{questionTitle(question)}</a></th>
                  <td>{formats[question.format]}</td>
                  <td className="admin-metadata">{question.author || '—'}</td>
                  <td className="admin-metadata"><QuestionDate submittedAt={question.submittedAt} /></td>
                  <td>
                    <Button type="button" size="1" variant="ghost" color="red" radius="large"
                      aria-label={`Удалить вопрос «${questionTitle(question)}»`} onClick={event => {
                        trigger.current = event.currentTarget;
                        setError('');
                        setSelected(question);
                      }}>Удалить</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Text as="p" color="gray" m="0" className="admin-empty">Вопросов пока нет.</Text>}
      </Card>
      <AlertDialog.Root open={Boolean(selected)} onOpenChange={open => { if (!open && !busy) setSelected(null); }}>
        <AlertDialog.Content className="admin-delete" onCloseAutoFocus={event => {
          event.preventDefault();
          (trigger.current?.isConnected ? trigger.current : heading.current)?.focus();
        }}>
          <AlertDialog.Title>Удалить вопрос?</AlertDialog.Title>
          <AlertDialog.Description size="2">{selected && questionTitle(selected)}</AlertDialog.Description>
          <ErrorMessage>{error}</ErrorMessage>
          <Flex gap="3" mt="4" justify="end">
            <AlertDialog.Cancel><Button type="button" variant="soft" color="gray" disabled={busy}>Отмена</Button></AlertDialog.Cancel>
            <Button type="button" color="red" onClick={confirm} disabled={busy}>{busy ? 'Удаляем…' : 'Удалить вопрос'}</Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </>
  );
}

function QuestionDetail({ question }) {
  const attachment = filename => '/admin/api' + questionApi(question.id) + '/media/' + encodeURIComponent(filename);
  const { openAnswer } = question;
  return (
    <>
      <a className="admin-back" href="/admin">← Все вопросы</a>
      <Card className="panel admin-detail">
        <Heading as="h1" size="7">{questionTitle(question)}</Heading>
        <dl className="admin-question-meta">
          <div><dt>Формат</dt><dd>{formats[question.format]}</dd></div>
          {question.author && <div><dt>Автор</dt><dd>{question.author}</dd></div>}
          <div><dt>Добавлен</dt><dd><QuestionDate submittedAt={question.submittedAt} /></dd></div>
          <div><dt>Фон</dt><dd>{backgrounds[question.background ?? 'grid']}</dd></div>
        </dl>
        {question.media && (question.format === 'video'
          ? <video src={attachment(question.media)} controls playsInline preload="metadata" aria-label="Видео вопроса" />
          : <img src={attachment(question.media)} alt="Фото вопроса" />)}
        {question.backgroundPhoto && <img src={attachment(question.backgroundPhoto)} alt="Фото фона вопроса" />}
        <section className="admin-answers">
          <Heading as="h2" size="5">{openAnswer ? 'Свободный ответ' : 'Варианты ответа'}</Heading>
          {openAnswer ? (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">{openAnswer.type === 'text' ? 'Правильный ответ' : 'Ответ фотографией'}</Text>
              {openAnswer.text && <Text as="p" m="0">{openAnswer.text}</Text>}
              {openAnswer.photo && <img src={attachment(openAnswer.photo)} alt="Фото правильного ответа" />}
            </div>
          ) : (
            <ol>
              {question.answers.map(({ text, photo, correct }, index) => (
                <li className="admin-answer" key={index}>
                  <div className="admin-answer-content">
                    {photo ? <img src={attachment(photo)} alt={`Вариант ${index + 1}`} /> : text}
                    {correct && <Badge color="green" radius="full">Верный ответ</Badge>}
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

export function Admin({ questionId }) {
  const path = questionId ? questionApi(questionId) : '/questions';
  const [screen, setScreen] = useState({ loading: true });
  const [logoutError, setLogoutError] = useState('');
  const onSessionExpired = useCallback(() => setScreen({ login: true }), []);
  const load = useCallback(async signal => {
    try {
      setScreen({ data: await adminRequest(path, { signal }) });
    } catch (error) {
      if (signal?.aborted) return;
      setScreen(error.status === 401 ? { login: true } : { error: error.message, authorized: error.status === 404 });
    }
  }, [path]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function signIn(credentials) {
    await adminRequest('/session', { method: 'POST', body: credentials });
    await load();
  }

  async function signOut() {
    try {
      await adminRequest('/session', { method: 'DELETE' });
      setScreen({ login: true });
      setLogoutError('');
    } catch (error) {
      if (error.status === 401) setScreen({ login: true });
      else setLogoutError(error.message);
    }
  }

  async function remove(id) {
    try {
      await adminRequest(questionApi(id), { method: 'DELETE' });
      setScreen(current => ({ data: current.data.filter(question => question.id !== id) }));
    } catch (error) {
      if (error.status === 401) setScreen({ login: true });
      else throw error;
    }
  }

  async function reset(body) {
    try {
      await adminRequest('/game/reset', { method: 'POST', body });
      await load();
    } catch (error) {
      if (error.status === 401) setScreen({ login: true });
      throw error;
    }
  }

  const canSignOut = screen.data || screen.authorized;
  return (
    <>
      <Header>
        {canSignOut && <Button type="button" variant="soft" radius="large" onClick={signOut}>Выйти</Button>}
      </Header>
      <main className="admin-main">
        <ErrorMessage>{logoutError}</ErrorMessage>
        {screen.loading && <Text role="status">Открываем кабинет…</Text>}
        {screen.login && <AdminLogin onLogin={signIn} />}
        {screen.error && (
          <>
            <a className="admin-back" href="/admin">← Все вопросы</a>
            <ErrorMessage>{screen.error}</ErrorMessage>
          </>
        )}
        {screen.data && (questionId ? <QuestionDetail question={screen.data} />
          : <QuestionTable questions={screen.data} remove={remove} reset={reset} onSessionExpired={onSessionExpired} />)}
      </main>
    </>
  );
}
