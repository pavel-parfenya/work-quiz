'use client';

import { Button, Card, Text } from '@radix-ui/themes';
import type { AuthorSessionResponse, QuestionCollectionStatus } from '@work-quiz/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Header } from '@/components/common/Header';
import { useCategories } from '@/hooks/use-categories';
import { useEditorViewport } from '@/hooks/use-editor-viewport';
import { useViewportWatcher } from '@/hooks/use-viewport-watcher';
import { parseJsonResponse } from '@/lib/api-client';
import { createInitialDraft, type QuestionDraft } from '@/lib/question-draft';
import { AuthorLogin } from './AuthorLogin';
import { FormStatusCard } from './FormStatusCard';
import { MyQuestions } from './MyQuestions';
import { QuestionEditor } from './QuestionEditor';

interface EditingQuestion {
  readonly id: string;
  readonly draft: QuestionDraft;
}

export function QuestionFormPage() {
  useViewportWatcher('question-form-page', true);
  const mobile = useEditorViewport();
  const { categories, refresh: refreshCategories } = useCategories();
  const [author, setAuthor] = useState<string | null | undefined>(undefined);
  const [changingAuthor, setChangingAuthor] = useState(false);
  const [active, setActive] = useState(false);
  const [closed, setClosed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [showingQuestions, setShowingQuestions] = useState(false);
  const [editing, setEditing] = useState<EditingQuestion | null>(null);
  const [newQuestion, setNewQuestion] = useState<QuestionDraft>(createInitialDraft);
  const [notice, setNotice] = useState('');
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const focusQuestion = useRef(false);
  const changeAuthor = useCallback(() => setChangingAuthor(true), []);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/question-author', { signal: controller.signal })
      .then(async response =>
        response.ok ? (await parseJsonResponse<AuthorSessionResponse>(response)).author : null,
      )
      .then(nextAuthor => {
        if (!controller.signal.aborted) setAuthor(nextAuthor ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAuthor(null);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (sending) return;
    const controller = new AbortController();

    async function check(): Promise<void> {
      try {
        const response = await fetch('/api/question-collection', { signal: controller.signal });
        if (!response.ok) return;
        const { active: nextActive, open } = await parseJsonResponse<QuestionCollectionStatus>(response);
        if (!controller.signal.aborted) {
          setActive(nextActive);
          setClosed(!open);
          if (!open) setSaved(false);
        }
      } catch {
        // The form handles network errors on submission.
      }
    }

    void check();
    const timer = setInterval(() => {
      void check();
    }, 5_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [sending]);

  function showQuestions(): void {
    setEditing(null);
    setNotice('');
    setShowingQuestions(true);
  }

  function returnToForm(): void {
    focusQuestion.current = true;
    setShowingQuestions(false);
    setSaved(false);
  }

  function startEditing(id: string, draft: QuestionDraft): void {
    focusQuestion.current = true;
    setEditing({ id, draft });
    setShowingQuestions(false);
  }

  function saveQuestion(): void {
    refreshCategories();
    if (editing) {
      showQuestions();
      setNotice('Изменения сохранены.');
      return;
    }
    setNewQuestion(createInitialDraft());
    setSaved(true);
  }

  const showStatus = !editing && (closed || saved);
  const editingId = editing?.id;

  useLayoutEffect(() => {
    if (!author || changingAuthor || showingQuestions) return;
    if (showStatus) {
      titleRef.current?.focus();
      return;
    }
    if (!focusQuestion.current) return;
    document.getElementById(mobile || editingId ? 'question-title' : 'question')?.focus({
      preventScroll: mobile,
    });
    if (mobile) window.scrollTo(0, 0);
    focusQuestion.current = false;
  }, [author, changingAuthor, showingQuestions, showStatus, editingId, mobile]);

  const showLogin = !author || changingAuthor;
  const statusTitleId = closed ? 'collection-closed-title' : 'success-title';
  const titleId = showLogin
    ? 'author-login-title'
    : showingQuestions
      ? 'my-questions-title'
      : showStatus
        ? statusTitleId
        : 'question-title';

  function updateDraft(updater: (current: QuestionDraft) => QuestionDraft): void {
    if (editing) {
      setEditing(current => (current ? { ...current, draft: updater(current.draft) } : null));
      return;
    }
    setNewQuestion(updater);
  }

  return (
    <>
      <Header form>
        {active && (
          <nav className="site-links" aria-label="Игра">
            <Button asChild variant="soft" radius="large">
              <a href="/play">Войти в игру</a>
            </Button>
            <Button asChild variant="surface" color="gray" radius="large">
              <a href="/screen">Общий экран</a>
            </Button>
          </nav>
        )}
      </Header>
      {showLogin && (
        <div className="landing-art" aria-hidden="true">
          <img className="landing-tree" src="/quiz-landing-tree.webp" width="232" height="270" alt="" />
        </div>
      )}
      <main className={showLogin ? 'landing-page' : 'question-workspace'}>
        <div className="intro">
          <p className="intro-kicker">
            <span aria-hidden="true">[</span> Новогодний квиз <b>2026</b>
            <span aria-hidden="true">]</span>
          </p>
          <h1>Подкинь вопрос</h1>
          <p className="intro-description">
            Офисный мем, история года или загадка про оливье. Присылай вопрос, который хочется задать всей
            команде.
          </p>
        </div>
        <section className="form-panel" aria-labelledby={titleId}>
          {showLogin &&
            (author === undefined ? (
              <Card className="panel">
                <Text id="author-login-title" role="status">
                  Открываем форму…
                </Text>
              </Card>
            ) : (
              <AuthorLogin
                author={author}
                mobile={mobile}
                onCancel={() => setChangingAuthor(false)}
                onSignedIn={name => {
                  focusQuestion.current = true;
                  setAuthor(name);
                  setChangingAuthor(false);
                }}
              />
            ))}
          {!showLogin && showingQuestions && (
            <MyQuestions
              onBack={returnToForm}
              onEdit={startEditing}
              onSignIn={changeAuthor}
              notice={notice}
            />
          )}
          {author &&
            !showingQuestions &&
            (showStatus ? (
              <FormStatusCard
                closed={closed}
                hidden={showLogin}
                author={author}
                titleId={statusTitleId}
                titleRef={titleRef}
                onAddAnother={returnToForm}
                onShowQuestions={showQuestions}
              />
            ) : (
              <QuestionEditor
                author={author}
                categories={categories}
                mobile={mobile}
                hidden={showLogin}
                questionId={editingId}
                draft={editing?.draft ?? newQuestion}
                setDraft={updateDraft}
                onShowQuestions={showQuestions}
                onAuthorChange={changeAuthor}
                sending={sending}
                setSending={setSending}
                onSaved={saveQuestion}
                onClosed={() => setClosed(true)}
              />
            ))}
        </section>
        <figure className="intro-figure">
          <img
            className="intro-photo"
            src="/quiz-ornament.jpg"
            width="1008"
            height="756"
            alt="Команда в костюмах на фоне серебристой мишуры и синих шаров"
          />
          <figcaption>
            <span aria-hidden="true">{'</>'}</span> Команда Foundevs на новогоднем корпоративе
          </figcaption>
        </figure>
      </main>
    </>
  );
}
