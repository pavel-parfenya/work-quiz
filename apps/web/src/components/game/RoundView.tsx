'use client';

import { Badge, Button, Card, Heading, Text } from '@radix-ui/themes';
import type { RoundView as RoundViewData } from '@work-quiz/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { PageNavigation } from '@/components/common/PageNavigation';
import { useFit } from '@/hooks/use-fit';
import type { PreviewRevealResponse } from '@/hooks/use-preview';
import type { ImageSourceResolver } from '@/hooks/use-round-images';
import { useSeconds } from '@/hooks/use-seconds';
import { pluralizeCorrectAnswers } from '@/lib/correct-answers';
import type { GameSnapshot } from '@/lib/game-clock';
import { measureRound, type RoundPage } from '@/lib/measure-round';
import { preparePhotoAnswer } from '@/lib/photo-crop';
import type { SoundCueName } from '@/lib/quiz-audio';
import { OpenAnswer } from './OpenAnswer';
import { RoundMedia } from './RoundMedia';
import { RoundOptions } from './RoundOptions';

function questionText(question: RoundViewData, showVideo: boolean): string {
  if (question.text) return question.text;
  if (question.format === 'video') return showVideo ? 'Посмотри видео' : 'Смотри видео на общем экране';
  if (question.format === 'photo') return 'Рассмотри фото';
  return 'Текст вопроса';
}

export interface RoundViewProps {
  snapshot: GameSnapshot;
  round: RoundViewData;
  screen: boolean;
  preview: boolean;
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
  onReveal: (response: PreviewRevealResponse) => void;
  connection: string;
  soundEnabled?: boolean;
  playSound?: (name: SoundCueName) => void;
  imageSource: ImageSourceResolver;
}

export function RoundView({
  snapshot,
  round,
  screen,
  preview,
  pending,
  submit,
  onReveal,
  connection,
  soundEnabled = false,
  playSound,
  imageSource,
}: RoundViewProps) {
  const { phase, players, pausedAt } = snapshot.state;
  const paused = pausedAt != null;
  const showVideo = screen || preview;
  const showMedia = Boolean(round.media) && (round.format !== 'video' || showVideo);
  const fullText = questionText(round, showVideo);
  const revealed = phase === 'reveal';
  const { answerMode } = round;
  const submitted = answerMode ? round.response : round.selected;
  const canAnswer = !screen && !revealed && !submitted;
  const seconds = useSeconds(snapshot);
  const lastTick = useRef(6);
  const [selection, setSelection] = useState<number[]>([]);
  const [textResponse, setTextResponse] = useState('');
  const [photoResponse, setPhotoResponse] = useState<File | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [failure, setFailure] = useState('');
  const panel = useRef<HTMLElement | null>(null);
  const [layout, setLayout] = useState<RoundPage[] | null>(null);
  const [index, setIndex] = useState(0);
  const revealMeasured = useRef(false);

  const optionIndexes = answerMode ? [0] : round.answers.map((_, optionIndex) => optionIndex);
  const pages: RoundPage[] = layout ?? [
    { text: fullText, visual: showMedia, choices: optionIndexes, title: 'Вопрос' },
  ];
  const page = Math.min(index, pages.length - 1);
  const currentPage = pages[page] ?? pages[0];
  const { text, visual, choices = [], title } = currentPage;

  const multipleCount =
    !answerMode && round.multiple
      ? (round.correctCount ??
        (round.correct && round.correct.length > 1 ? round.correct.length : null))
      : null;
  const multipleLabel = multipleCount ? pluralizeCorrectAnswers(multipleCount) : null;

  const revealHint =
    answerMode === 'photo' && !round.referencePhoto
      ? 'Приём фотоответов завершён'
      : answerMode
        ? 'Правильный ответ'
        : multipleCount
          ? `Правильные ответы (${multipleCount})`
          : 'Правильные ответы';
  const answerHint =
    answerMode === 'photo'
      ? 'Ответь фотографией'
      : answerMode === 'text'
        ? 'Ответь текстом'
        : multipleLabel
          ? `Выберите ${multipleLabel}`
          : round.multiple
            ? 'Выберите все подходящие варианты'
            : 'Выберите один вариант';
  const hint = revealed
    ? revealHint
    : !screen && submitted
      ? 'Ответ принят. Ждём остальных.'
      : answerHint;
  const highlightMultipleHint = !revealed && Boolean(multipleLabel) && (screen || !submitted);
  const ready =
    answerMode === 'text'
      ? Boolean(textResponse.trim())
      : answerMode === 'photo'
        ? Boolean(photoResponse)
        : selection.length > 0;

  useFit(panel, JSON.stringify([phase, hint, failure, connection, showMedia]), () => {
    const element = panel.current;
    if (!element || element.querySelector('.open-answer .rt-TextFieldInput:focus')) return;
    const next = measureRound(element, fullText, showMedia);
    setLayout(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    const targetOption = answerMode ? 0 : round.correct?.[0];
    const correctPage =
      revealed && !revealMeasured.current && targetOption !== undefined
        ? next.findIndex(entry => entry.choices?.includes(targetOption))
        : -1;
    if (revealed) revealMeasured.current = true;
    setIndex(current => (correctPage >= 0 ? correctPage : Math.min(current, next.length - 1)));
  });

  useEffect(() => {
    if (preview && !revealed && seconds === 0) onReveal([]);
  }, [preview, revealed, seconds, onReveal]);

  useEffect(() => {
    if (screen && !paused && phase === 'question' && seconds > 0 && seconds < lastTick.current) {
      lastTick.current = seconds;
      playSound?.(seconds === 1 ? 'lastTick' : 'tick');
    }
  }, [screen, phase, seconds, paused, playSound]);

  async function attachPhoto(file: File): Promise<void> {
    setPreparingPhoto(true);
    setFailure('');
    try {
      setPhotoResponse(await preparePhotoAnswer(file));
    } catch {
      setFailure('Не удалось подготовить фото. Попробуй другую картинку.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canAnswer || paused || pending || preparingPhoto || !seconds || !ready) return;
    if (preview) {
      if (answerMode === 'photo' && photoResponse) {
        onReveal(photoResponse);
        return;
      }
      if (answerMode === 'text') {
        onReveal(textResponse.trim());
        return;
      }
      onReveal(selection);
      return;
    }

    setFailure('');
    try {
      if (answerMode === 'photo' && photoResponse) {
        const data = new FormData();
        data.set('question-id', round.id);
        data.set('photo', photoResponse);
        await submit('/answer', data);
        return;
      }
      await submit(
        '/answer',
        answerMode === 'text'
          ? { questionId: round.id, responseText: textResponse.trim() }
          : { questionId: round.id, selected: selection },
      );
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : 'Не удалось отправить ответ.');
    }
  }

  const content = (
    <>
      <div className="round-heading">
        <Badge variant="surface" color="gray" size="2" id="round-index">
          Вопрос {round.index} из {round.total}
        </Badge>
        {multipleLabel && (
          <Badge className="round-multi-badge" size="2" radius="large" id="round-correct-count">
            {multipleLabel}
          </Badge>
        )}
        {screen && (
          <Badge variant="surface" color="gray" size="2" id="answer-count">
            Ответили {round.answeredCount ?? 0} из {players.length}
          </Badge>
        )}
        <Badge className="timer" size="2" radius="large" hidden={preview && revealed && !seconds}>
          <span>{revealed ? 'Дальше через' : 'Осталось'}</span> <b id="timer">{seconds} с</b>
        </Badge>
      </div>
      {round.author && (
        <Text as="p" size="2" color="gray" className="round-author">
          Автор — <strong>{round.author}</strong>
        </Text>
      )}
      <div
        className={`round-content${pages.length > 1 ? ' paged' : ''}${visual && !text ? ' media-only' : ''}`}
      >
        <Heading as="h1" className="question-text" id="round-question" hidden={!text}>
          {text ?? fullText}
        </Heading>
        <div className="round-visual" hidden={!visual}>
          {showMedia && (
            <RoundMedia
              round={round}
              revealed={revealed}
              snapshot={snapshot}
              imageSource={imageSource}
              soundEnabled={soundEnabled}
              canReplay={screen}
            />
          )}
        </div>
        <div className="round-options" hidden={!choices.length}>
          <Text
            as="p"
            size="2"
            weight={highlightMultipleHint ? 'bold' : 'medium'}
            className={`round-hint${highlightMultipleHint ? ' round-hint-multiple' : ''}`}
          >
            {highlightMultipleHint && !screen && multipleCount
              ? `${hint} · выбрано ${selection.length} из ${multipleCount}`
              : hint}
          </Text>
          {answerMode ? (
            <OpenAnswer
              round={round}
              revealed={revealed}
              canAnswer={canAnswer}
              imageSource={imageSource}
              disabled={paused || pending || preparingPhoto || !seconds}
              preparingPhoto={preparingPhoto}
              visible={choices}
              textResponse={textResponse}
              photoResponse={photoResponse}
              onError={setFailure}
              onPhotoSelect={file => {
                void attachPhoto(file);
              }}
              onTextChange={value => {
                setTextResponse(value);
                setFailure('');
              }}
            />
          ) : (
            <RoundOptions
              round={round}
              screen={screen}
              revealed={revealed}
              disabled={!canAnswer || paused || !seconds}
              imageSource={imageSource}
              visible={choices}
              selected={round.selected ?? selection}
              onChange={setSelection}
            />
          )}
        </div>
      </div>
      <div className="round-footer">
        {canAnswer && <ErrorMessage id="answer-error">{failure}</ErrorMessage>}
        <PageNavigation
          className="round-navigation"
          label="Страницы вопроса"
          page={page}
          total={pages.length}
          title={title}
          onChange={setIndex}
        />
        {!screen && (
          <Button
            type="submit"
            className="game-submit"
            radius="large"
            id="send-answer"
            hidden={!canAnswer}
            disabled={!canAnswer || paused || pending || preparingPhoto || !seconds || !ready}
          >
            Ответить
          </Button>
        )}
      </div>
    </>
  );

  if (screen) {
    return (
      <Card asChild className="question-card">
        <section
          ref={element => {
            panel.current = element;
          }}
          className="viewport-panel"
          id="round-panel"
        >
          {content}
        </section>
      </Card>
    );
  }

  return (
    <Card asChild className="question-card">
      <form
        ref={element => {
          panel.current = element;
        }}
        className="viewport-panel"
        id="round-panel"
        onSubmit={send}
      >
        {content}
      </form>
    </Card>
  );
}
