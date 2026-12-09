import {
  Badge, Button, Card, Checkbox, Dialog, Flex, Heading, IconButton, SegmentedControl, Text, TextArea, TextField, VisuallyHidden,
} from '@radix-ui/themes';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formats, maxAnswers, maxAuthorNameLength, maxOpenAnswerLength, maxUploadBytes } from '../public/formats.js';
import { mobileQuestionForm } from '../public/viewport.js';
import { MyQuestions } from './my-questions.jsx';
import { PhotoCrop } from './photo-crop.jsx';
import { newAnswer, previewDraft, questionFormData } from './question-draft.js';
import { ChoiceSelect, ErrorMessage, FileButton, Header, useObjectUrl } from './ui.jsx';

const backgroundOptions = { grid: 'Клетка', lilac: 'Лиловый', graphite: 'Графит', photo: 'Своё фото' };
const answerTypes = { text: 'Текст', photo: 'Фото' };
const answerModes = { choices: 'С вариантами', text: 'Текстом', photo: 'Фотографией' };
const questionFormats = { ...answerTypes, video: 'Видео' };
const placeholders = ['Перенесли на январь', 'Выкатили под куранты'];
const stepNames = { question: 'Вопрос', answers: 'Ответы' };
const editorViewport = window.matchMedia(mobileQuestionForm);
const initialDraft = () => ({
  format: 'text', text: '', media: null, videoDurationMs: 0, background: 'grid', backgroundPhoto: null,
  answers: [newAnswer(1), newAnswer(2)],
  answerMode: 'choices', referenceText: '', referencePhoto: null,
});

function subscribeToEditorViewport(callback) {
  editorViewport.addEventListener('change', callback);
  return () => editorViewport.removeEventListener('change', callback);
}

function EditorSelect({ mobile, id, label, options, value, onChange, size }) {
  if (!mobile) return <ChoiceSelect {...{ id, label, options, value, onChange, size }} />;
  return (
    <select className="editor-select" id={id} aria-label={label} value={value}
      onChange={event => onChange(event.target.value)}>
      {Object.entries(options).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  );
}

function invalidField(id, message) {
  return message ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
}

function Upload({ id, label, title = 'Прикрепить картинку', format, file, onChange, onDuration, validation }) {
  const constraints = formats[format];
  const url = useObjectUrl(file);
  const [error, setError] = useState('');
  const [source, setSource] = useState(null);
  const message = error || validation;
  function choose(event) {
    const input = event.currentTarget;
    const [selected] = input.files;
    input.value = '';
    if (!selected) return;
    if (selected.size > constraints.maxBytes || !selected.size) {
      if (format === 'video') onChange(null);
      setError(`Проверь размер файла «${selected.name}». ${constraints.description}.`);
    } else {
      if (format === 'photo') setSource({ file: selected, input });
      else onChange(selected);
      setError('');
    }
  }

  function unavailable() {
    onChange(null);
    setError(`Не удалось открыть «${file.name}». ${constraints.description}.`);
  }

  return (
    <div className="upload">
      <FileButton id={id} className="upload-control" aria-label={label}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? `${id}-hint ${id}-error` : `${id}-hint`} accept={constraints.accept} onChange={choose}>
        <span className="upload-icon" aria-hidden="true">+</span>
        <span>
          <span className="upload-title">{file?.name ?? title}</span>
          <span className="upload-hint" id={`${id}-hint`}>{constraints.description}</span>
        </span>
      </FileButton>
      <ErrorMessage id={`${id}-error`} className="upload-error">{message}</ErrorMessage>
      {url && (
        <div className="media-preview">
          {format === 'video'
            ? <video src={url} controls playsInline preload="metadata" onError={unavailable}
                onLoadedMetadata={event => {
                  const { duration } = event.currentTarget;
                  onDuration(Number.isFinite(duration) ? Math.ceil(duration * 1000) : 0);
                }} />
            : <img alt="Предпросмотр вложения" src={url} onError={unavailable} />}
        </div>
      )}
      {source && (
        <PhotoCrop source={source} onCancel={() => setSource(null)} onSave={photo => {
          onChange(photo);
          setSource(null);
        }} />
      )}
    </div>
  );
}

function PreviewFrame({ data, duration, onClose }) {
  const frame = useRef(null);
  useLayoutEffect(() => {
    const urls = [];
    const draft = previewDraft(data, duration, file => {
      const url = URL.createObjectURL(file);
      urls.push(url);
      return url;
    });
    function receive(event) {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'quiz-preview-close') onClose();
      if (event.data?.type === 'quiz-preview-ready') {
        event.source.postMessage({ type: 'quiz-preview-show', draft }, location.origin);
      }
    }
    window.addEventListener('message', receive);
    return () => {
      window.removeEventListener('message', receive);
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [data, duration, onClose]);
  return <iframe ref={frame} id="preview-player" src="/?preview" title="Экран игрока" allow="autoplay" />;
}

function AnswerEditor({ answer, index, mobile, removable, onChange, onRemove, validation }) {
  const number = index + 1;
  const textId = `answer-text-${answer.id}`;
  const photoId = `answer-photo-${answer.id}`;
  const correctId = `answer-correct-${answer.id}`;
  const errorFor = id => validation?.id === id ? validation.message : '';
  return (
    <Card className="answer" size="1">
      <Flex className="answer-heading" align="center" justify="between" gap="2">
        <Text id={`answer-title-${answer.id}`} tabIndex={-1} size="2" weight="bold">Вариант {number}</Text>
        <Flex align="center" gap="1">
          <EditorSelect mobile={mobile} id={`answer-type-${answer.id}`} label={`Формат варианта ${number}`} value={answer.type}
            options={answerTypes} onChange={type => onChange({ type })} size="1" />
          {removable && (
            <IconButton type="button" className="remove-answer" variant="ghost" color="gray" radius="large"
              aria-label={`Удалить вариант ${number}`} onClick={onRemove}>×</IconButton>
          )}
        </Flex>
      </Flex>
      {answer.type === 'text'
        ? <>
            <TextField.Root id={textId} aria-label={`Текст варианта ${number}`} radius="large"
              {...invalidField(textId, errorFor(textId))} enterKeyHint={mobile ? 'done' : undefined}
              maxLength={160} required value={answer.value} onChange={event => onChange({ value: event.target.value })}
              placeholder={placeholders[index] ?? 'Напиши вариант ответа'} />
            <ErrorMessage id={`${textId}-error`}>{errorFor(textId)}</ErrorMessage>
          </>
        : <Upload id={photoId} label={`Картинка варианта ${number}`} format="photo"
            validation={errorFor(photoId)} file={answer.photo} onChange={photo => onChange({ photo })} />}
      <Text as="label" className="answer-correct" size="2" weight="medium">
        <Checkbox id={correctId} aria-label={`Вариант ${number} правильный`} {...invalidField(correctId, errorFor(correctId))}
          checked={answer.correct} onCheckedChange={correct => onChange({ correct })} />
        Верный ответ
      </Text>
      <ErrorMessage id={`${correctId}-error`}>{errorFor(correctId)}</ErrorMessage>
    </Card>
  );
}

function QuestionEditor({ author, mobile, hidden, questionId, draft, setDraft, onShowQuestions, onAuthorChange, onSaved, onClosed, sending, setSending }) {
  const nextId = useRef(Math.max(...draft.answers.map(answer => Number(answer.id))));
  const requestPending = useRef(false);
  const [focus, setFocus] = useState(null);
  const [step, setStep] = useState('question');
  const [error, setError] = useState('');
  const [validation, setValidation] = useState(null);
  const [preview, setPreview] = useState(null);
  const closePreview = useCallback(() => setPreview(null), []);

  const { format, text, media, videoDurationMs, background, backgroundPhoto, answers } = draft;
  const { answerMode, referenceText, referencePhoto } = draft;
  const hasMedia = format !== 'text';
  const onQuestion = mobile && step === 'question';
  const errorFor = id => validation?.id === id ? validation.message : '';

  useLayoutEffect(() => {
    if (!focus || hidden) return;
    const target = document.getElementById(focus);
    target?.focus({ preventScroll: mobile });
    if (mobile && focus === 'question-title') window.scrollTo(0, 0);
    else if (mobile) target?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    setFocus(null);
  }, [focus, hidden, mobile]);

  function update(patch) {
    setError('');
    setValidation(null);
    setDraft(current => ({ ...current, ...patch }));
  }

  function addAnswer() {
    const answer = newAnswer(++nextId.current);
    update({ answers: [...answers, answer] });
    setFocus(`answer-${mobile ? 'title' : 'text'}-${answer.id}`);
  }

  function removeAnswer(index) {
    const next = answers[index + 1] ?? answers[index - 1];
    update({ answers: answers.filter((_, position) => position !== index) });
    setFocus(`answer-type-${next.id}`);
  }

  function missing(id, message, section = 'question') {
    setValidation({ id, message });
    if (mobile) setStep(section);
    setFocus(mobile ? id + '-error' : id);
    return false;
  }

  function validateQuestion() {
    if (!hasMedia && !text.trim()) return missing('question', 'Напиши текст вопроса.');
    if (hasMedia && !media) return missing('question-media', 'Прикрепи файл вопроса.');
    if (background === 'photo' && !backgroundPhoto) {
      return missing('background-media', 'Прикрепи картинку для фона.');
    }
    return true;
  }

  function validateAnswers() {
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
    if (!answers.some(answer => answer.correct)) {
      return missing(`answer-correct-${answers[0].id}`, 'Отметь хотя бы один правильный вариант.', 'answers');
    }
    return true;
  }

  function goTo(section) {
    if (section === step || (section === 'answers' && !validateQuestion())) return;
    setValidation(null);
    setError('');
    setStep(section);
    setFocus('question-title');
  }

  async function send(event) {
    event.preventDefault();
    if (requestPending.current) return;
    if (onQuestion) return goTo('answers');
    if (!validateQuestion() || !validateAnswers()) return;
    const data = questionFormData(draft, author);
    const fileBytes = [...data.values()].reduce((total, value) => total + (value instanceof File ? value.size : 0), 0);
    if (fileBytes > maxUploadBytes) {
      setError('Суммарный размер файлов превышает 25 МБ.');
      return;
    }
    requestPending.current = true;
    setSending(true);
    setError('');
    try {
      const path = questionId ? `/api/questions/${questionId}` : '/api/questions';
      const response = await fetch(path, { method: questionId ? 'PUT' : 'POST', body: data });
      const result = await response.json();
      if (response.status === 409 && !questionId) onClosed();
      else if (response.status === 401) onAuthorChange();
      else if (response.ok) onSaved();
      else setError(result.error ?? 'Не удалось сохранить вопрос. Попробуй ещё раз.');
    } catch {
      setError('Не удалось отправить вопрос. Проверь связь и попробуй ещё раз.');
    } finally {
      requestPending.current = false;
      setSending(false);
    }
  }

  return (
    <Dialog.Root open={Boolean(preview)} onOpenChange={open => setPreview(open ? { data: questionFormData(draft, author), duration: videoDurationMs } : null)}>
      <Card asChild className="question-editor">
        <form id="question-form" hidden={hidden} noValidate onSubmit={send}
          onKeyDown={mobile ? event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing || !event.target.matches('.rt-TextFieldInput')) return;
            event.preventDefault();
            event.target.blur();
          } : undefined}>
          <Heading as="h2" size="6" id="question-title" tabIndex={-1}>
            {mobile && step === 'answers' ? 'Ответы' : questionId ? 'Редактировать вопрос' : 'Твой вопрос'}
          </Heading>
          <div className="question-author">
            <Text size="2" color="gray">Автор — <strong>{author}</strong></Text>
            <Flex wrap="wrap" gap="2" className="question-author-actions">
              {!questionId && <Button type="button" size="1" variant="ghost" color="gray" radius="large"
                onClick={onAuthorChange} disabled={sending}>Сменить никнейм</Button>}
              <Button type="button" size="1" variant="surface" color="gray" radius="large"
                onClick={onShowQuestions} disabled={sending}>{questionId ? 'Отменить редактирование' : 'Мои вопросы'}</Button>
            </Flex>
          </div>
          {mobile && (
            <nav className="question-steps" aria-label="Шаги заполнения вопроса">
              {Object.entries(stepNames).map(([id, label], index) => (
                <button key={id} type="button" aria-controls={`editor-${id}`} aria-current={step === id ? 'step' : undefined}
                  disabled={sending} onClick={() => goTo(id)}>
                  <span aria-hidden="true">{index + 1}</span> {label}
                </button>
              ))}
            </nav>
          )}
          <div className="form-content" role="region" aria-label="Поля вопроса" tabIndex={mobile ? undefined : 0}>
            <div className="question-step" id="editor-question" hidden={mobile && !onQuestion}>
              <div className="question-fields">
                <fieldset>
                  <legend id="format-label">Формат вопроса</legend>
                  <SegmentedControl.Root className="format-choices" radius="large" aria-labelledby="format-label" value={format}
                    onValueChange={format => update({ format, media: null, videoDurationMs: 0 })}>
                    {Object.entries(questionFormats).map(([value, name]) => (
                      <SegmentedControl.Item key={value} value={value}>{name}</SegmentedControl.Item>
                    ))}
                  </SegmentedControl.Root>
                </fieldset>
                <div className="question-field">
                  <Text as="label" size="2" weight="medium" htmlFor="question">{hasMedia ? 'Подпись к вопросу (необязательно)' : 'Текст вопроса'}</Text>
                  <TextArea id="question" radius="large" rows={mobile ? 4 : 2} maxLength={500} required={!hasMedia} value={text}
                    {...invalidField('question', errorFor('question'))}
                    onChange={event => update({ text: event.target.value })}
                    placeholder={hasMedia ? 'Что происходит в кадре?' : 'Какой статус у задачи «до Нового года»?'} />
                  <ErrorMessage id="question-error">{errorFor('question')}</ErrorMessage>
                </div>
              </div>
              {hasMedia && (
                <Upload key={format} id="question-media" label="Файл вопроса" title="Прикрепить файл"
                  format={format} file={media} validation={errorFor('question-media')} onChange={media => update({ media, videoDurationMs: 0 })}
                  onDuration={videoDurationMs => update({ videoDurationMs })} />
              )}
              <div>
                <div className="background-field">
                  <Text as="label" size="2" weight="medium" htmlFor="background">Фон вопроса</Text>
                  <EditorSelect mobile={mobile} id="background" value={background} options={backgroundOptions} onChange={background => update({ background })} />
                </div>
                {background === 'photo' && (
                  <Upload id="background-media" label="Картинка для фона" format="photo"
                    file={backgroundPhoto} validation={errorFor('background-media')} onChange={backgroundPhoto => update({ backgroundPhoto })} />
                )}
              </div>
            </div>
            <div className="question-step" id="editor-answers" hidden={onQuestion}>
              <div className="background-field">
                <Text as="label" size="2" weight="medium" htmlFor="answer-mode">Как игрок отвечает</Text>
                <EditorSelect mobile={mobile} id="answer-mode" value={answerMode} options={answerModes} onChange={answerMode => update({ answerMode })} />
              </div>
              {answerMode === 'text' && (
                <div className="reference-field">
                  <Text as="label" size="2" weight="medium" htmlFor="reference-text">Правильный ответ</Text>
                  <TextField.Root id="reference-text" radius="large" maxLength={maxOpenAnswerLength} required
                    {...invalidField('reference-text', errorFor('reference-text'))} enterKeyHint={mobile ? 'done' : undefined}
                    value={referenceText} onChange={event => update({ referenceText: event.target.value })} />
                  <ErrorMessage id="reference-text-error">{errorFor('reference-text')}</ErrorMessage>
                </div>
              )}
              {answerMode === 'photo' && (
                <div>
                  <Text as="p" className="hint" size="2" color="gray">После вопроса игроки увидят все фотоответы и проголосуют за лучший. Голосование не влияет на общий счёт.</Text>
                  <Upload id="reference-photo" label="Фото правильного ответа (необязательно)" title="Фото правильного ответа (необязательно)"
                    format="photo" file={referencePhoto} onChange={referencePhoto => update({ referencePhoto })} />
                  {referencePhoto && <Button type="button" size="1" mt="2" variant="ghost" color="gray" radius="large"
                    onClick={() => update({ referencePhoto: null })}>Удалить фото правильного ответа</Button>}
                </div>
              )}
              {answerMode === 'choices' && <fieldset className="answers">
                <legend>Варианты ответа</legend>
                <Text as="p" className="hint" size="2" color="gray">Можно отметить несколько верных вариантов.</Text>
                <div id="answer-list">
                  {answers.map((answer, index) => (
                    <AnswerEditor key={answer.id} answer={answer} index={index} mobile={mobile} removable={answers.length > 2} validation={validation}
                      onRemove={() => removeAnswer(index)}
                      onChange={patch => update({ answers: answers.map(row => row.id === answer.id ? { ...row, ...patch } : row) })} />
                  ))}
                </div>
                {answers.length < maxAnswers && (
                  <Button type="button" variant="soft" radius="large" id="add-answer" onClick={addAnswer}>
                    <span aria-hidden="true">+</span> Добавить вариант
                  </Button>
                )}
              </fieldset>}
            </div>
          </div>
          <ErrorMessage id="form-error">{error}</ErrorMessage>
          {onQuestion && (
            <div className="question-form-actions question-next">
              <Button type="submit" radius="large">Дальше к ответам</Button>
            </div>
          )}
          <div className="question-form-actions" hidden={onQuestion}>
            <Dialog.Trigger>
              <Button type="button" variant="soft" radius="large" id="open-preview">Предпросмотр</Button>
            </Dialog.Trigger>
            <Button type="submit" radius="large" id="send" disabled={sending}>
              {questionId ? (sending ? 'Сохраняем…' : 'Сохранить изменения') : (sending ? 'Отправляем…' : 'Отправить вопрос')}
            </Button>
          </div>
        </form>
      </Card>
      {preview && (
        <Dialog.Content className="preview-dialog" aria-describedby={undefined}>
          <VisuallyHidden><Dialog.Title>Предпросмотр вопроса</Dialog.Title></VisuallyHidden>
          <PreviewFrame {...preview} onClose={closePreview} />
        </Dialog.Content>
      )}
    </Dialog.Root>
  );
}

function AuthorLogin({ author, mobile, onSignedIn, onCancel }) {
  const [name, setName] = useState(author ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function signIn(event) {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > maxAuthorNameLength) {
      setError(`Введи никнейм длиной от 1 до ${maxAuthorNameLength} символов.`);
      return;
    }

    setPending(true);
    setError('');
    try {
      const response = await fetch('/api/question-author', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const result = await response.json();
      if (response.ok && result.author) onSignedIn(result.author);
      else setError(result.error ?? 'Не удалось войти. Попробуй ещё раз.');
    } catch {
      setError('Не удалось войти. Проверь связь и попробуй ещё раз.');
    } finally {
      setPending(false);
    }
  }

  return (
    <Card asChild className="panel author-login">
      <form onSubmit={signIn} noValidate>
        <img className="login-ornament" src="/quiz-landing-ornament.webp" width="224" height="150" alt="" />
        <Heading as="h2" size="6" id="author-login-title">{author ? 'Сменить никнейм' : 'Вход для автора'}</Heading>
        <Text as="p" size="2" color="gray">Никнейм будет виден рядом с твоими вопросами.</Text>
        <label htmlFor="author-name">Никнейм</label>
        <TextField.Root id="author-name" radius="large" autoComplete="nickname" autoFocus={Boolean(author) && !mobile}
          placeholder="Как тебя зовут?"
          enterKeyHint="go"
          required value={name} onChange={event => setName(event.target.value)} />
        <ErrorMessage>{error}</ErrorMessage>
        <div className="author-login-actions">
          {author && <Button type="button" variant="surface" color="gray" radius="large"
            disabled={pending} onClick={onCancel}>Отмена</Button>}
          <Button type="submit" radius="large" disabled={pending}>
            {pending ? 'Входим…' : 'Продолжить'}
            {!pending && <span className="login-arrow" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function QuestionForm() {
  const mobile = useSyncExternalStore(subscribeToEditorViewport, () => editorViewport.matches);
  const [author, setAuthor] = useState(undefined);
  const [changingAuthor, setChangingAuthor] = useState(false);
  const [active, setActive] = useState(false);
  const [closed, setClosed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [showingQuestions, setShowingQuestions] = useState(false);
  const [editing, setEditing] = useState(null);
  const [newQuestion, setNewQuestion] = useState(initialDraft);
  const [notice, setNotice] = useState('');
  const titleRef = useRef(null);
  const focusQuestion = useRef(false);
  const changeAuthor = useCallback(() => setChangingAuthor(true), []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/question-author', { signal: controller.signal })
      .then(async response => response.ok ? (await response.json()).author : null)
      .then(author => { if (!controller.signal.aborted) setAuthor(author ?? null); })
      .catch(() => { if (!controller.signal.aborted) setAuthor(null); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (sending) return;
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch('/api/question-collection', { signal: controller.signal });
        if (response.ok) {
          const { active, open } = await response.json();
          if (!controller.signal.aborted) {
            setActive(active);
            setClosed(!open);
            if (!open) setSaved(false);
          }
        }
      } catch {
        // The form handles network errors on submission.
      }
    }
    check();
    const timer = setInterval(check, 5000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [sending]);

  function showQuestions() {
    setEditing(null);
    setNotice('');
    setShowingQuestions(true);
  }

  function returnToForm() {
    focusQuestion.current = true;
    setShowingQuestions(false);
    setSaved(false);
  }

  function startEditing(id, draft) {
    focusQuestion.current = true;
    setEditing({ id, draft });
    setShowingQuestions(false);
  }

  function saveQuestion() {
    if (editing) {
      showQuestions();
      setNotice('Изменения сохранены.');
    } else {
      setNewQuestion(initialDraft());
      setSaved(true);
    }
  }

  const showStatus = !editing && (closed || saved);
  const editingId = editing?.id;
  useLayoutEffect(() => {
    if (!author || changingAuthor || showingQuestions) return;
    if (showStatus) titleRef.current?.focus();
    else if (focusQuestion.current) {
      document.getElementById(mobile || editingId ? 'question-title' : 'question')?.focus({ preventScroll: mobile });
      if (mobile) window.scrollTo(0, 0);
      focusQuestion.current = false;
    }
  }, [author, changingAuthor, showingQuestions, showStatus, editingId, mobile]);

  const showLogin = !author || changingAuthor;
  const statusTitleId = closed ? 'collection-closed-title' : 'success-title';
  const titleId = showLogin ? 'author-login-title' : showingQuestions ? 'my-questions-title' : showStatus ? statusTitleId : 'question-title';
  return (
    <>
      <Header form>
        {active && <nav className="site-links" aria-label="Игра">
          <Button asChild variant="soft" radius="large"><a href="/play">Войти в игру</a></Button>
          <Button asChild variant="surface" color="gray" radius="large"><a href="/screen">Общий экран</a></Button>
        </nav>}
      </Header>
      {showLogin && <div className="landing-art" aria-hidden="true">
        <img className="landing-tree" src="/quiz-landing-tree.webp" width="232" height="270" alt="" />
      </div>}
      <main className={showLogin ? 'landing-page' : 'question-workspace'}>
        <div className="intro">
          <p className="intro-kicker"><span aria-hidden="true">[</span> Новогодний квиз <b>2026</b><span aria-hidden="true">]</span></p>
          <h1>Подкинь вопрос</h1>
          <p className="intro-description">Офисный мем, история года или загадка про оливье. Присылай вопрос, который хочется задать всей команде.</p>
        </div>
        <section className="form-panel" aria-labelledby={titleId}>
          {showLogin && (author === undefined
            ? <Card className="panel"><Text id="author-login-title" role="status">Открываем форму…</Text></Card>
            : <AuthorLogin author={author} mobile={mobile} onCancel={() => setChangingAuthor(false)} onSignedIn={name => {
                focusQuestion.current = true;
                setAuthor(name);
                setChangingAuthor(false);
              }} />)}
          {!showLogin && showingQuestions && <MyQuestions onBack={returnToForm} onEdit={startEditing}
            onSignIn={changeAuthor} notice={notice} />}
          {author && !showingQuestions && (showStatus ? (
            <Card className="panel success" hidden={showLogin} id={closed ? 'collection-closed' : 'success'}>
              {!closed && <Badge className="success-mark" color="green" radius="full" aria-hidden="true">✓</Badge>}
              <Heading as="h2" size="6" id={statusTitleId} ref={titleRef} tabIndex={-1}>{closed ? 'Приём вопросов закрыт' : 'Вопрос принят!'}</Heading>
              <p className="saved-author">{closed ? 'Квиз уже начался.' : <>Автор вопроса — <strong>{author}</strong></>}</p>
              <Flex gap="2" wrap="wrap" className="question-library-actions">
                {!closed && <Button type="button" radius="large" id="send-another" onClick={returnToForm}>Добавить ещё вопрос</Button>}
                <Button type="button" variant="surface" color="gray" radius="large" onClick={showQuestions}>Мои вопросы</Button>
              </Flex>
            </Card>
          ) : <QuestionEditor author={author} mobile={mobile} hidden={showLogin} questionId={editingId}
            draft={editing?.draft ?? newQuestion} setDraft={editing ? update => setEditing(current => ({ ...current, draft: update(current.draft) })) : setNewQuestion}
            onShowQuestions={showQuestions} onAuthorChange={changeAuthor}
            sending={sending} setSending={setSending} onSaved={saveQuestion} onClosed={() => setClosed(true)} />)}
        </section>
        <figure className="intro-figure">
          <img className="intro-photo" src="/quiz-ornament.jpg" width="1008" height="756"
            alt="Команда в костюмах на фоне серебристой мишуры и синих шаров" />
          <figcaption><span aria-hidden="true">{'</>'}</span> Команда Foundevs на новогоднем корпоративе</figcaption>
        </figure>
      </main>
    </>
  );
}
