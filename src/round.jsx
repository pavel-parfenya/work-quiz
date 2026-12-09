import { Badge, Button, Card, CheckboxCards, Heading, RadioCards, Text, TextField } from '@radix-ui/themes';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { formats, maxOpenAnswerLength } from '../public/formats.js';
import { splitQuestion } from '../public/round-layout.js';
import { containsContent, packPages } from '../public/viewport.js';
import { gameTime, useSeconds } from './game-state.js';
import { preparePhotoAnswer } from './photo-crop.js';
import { ErrorMessage, FileButton } from './ui.jsx';
import { measureHidden, PageNavigation, showOnly, useFit } from './viewport.jsx';

const letters = ['А', 'Б', 'В', 'Г', 'Д', 'Е'];

function questionText(question) {
  if (question.text) return question.text;
  if (question.format === 'video') return 'Посмотри видео';
  if (question.format === 'photo') return 'Рассмотри фото';
  return 'Текст вопроса';
}

function RoundMedia({ round, revealed, snapshot, imageSource }) {
  const videoRef = useRef(null);
  const resumeVideo = useRef(false);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState('');
  const paused = snapshot.state.pausedAt != null;

  function elapsedSeconds() {
    return Math.max(0, gameTime(snapshot) - round.openedAt) / 1000;
  }

  function syncVideo(video) {
    if (revealed || video.seeking || !video.seekable.length) return;
    const target = Math.min(video.duration || Infinity, elapsedSeconds());
    if (Math.abs(video.currentTime - target) >= .25) video.currentTime = target;
  }

  const alignPlayback = useEffectEvent(video => syncVideo(video));
  const syncOnReturn = useEffectEvent(() => {
    const video = videoRef.current;
    if (!document.hidden && !paused && video && !video.paused) syncVideo(video);
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (revealed) {
      resumeVideo.current = false;
      video.pause();
    } else if (paused) {
      resumeVideo.current ||= !video.paused;
      video.pause();
      alignPlayback(video);
    } else if (resumeVideo.current) {
      resumeVideo.current = false;
      alignPlayback(video);
      video.play().catch(() => {});
    }
  }, [paused, revealed]);

  useEffect(() => {
    if (round.format !== 'video') return;
    function onVisibilityChange() { syncOnReturn(); }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [round.format]);

  if (!round.media) return null;
  return (
    <div id="round-media" className="round-media">
      {round.format === 'video' ? (
        <>
          <video ref={videoRef} src={round.media} muted={muted} controls={!paused} playsInline aria-label="Видео вопроса"
            onError={() => setError('Видео не воспроизводится в этом браузере.')}
            onPlay={event => { if (paused) event.currentTarget.pause(); }}
            onPlaying={event => { if (!paused) syncVideo(event.currentTarget); }}
            onVolumeChange={event => setMuted(event.currentTarget.muted)}
            onLoadedMetadata={event => {
              if (revealed) return;
              const video = event.currentTarget;
              if (elapsedSeconds() >= (round.videoDurationMs ?? Infinity) / 1000) return;
              syncVideo(video);
              if (paused) resumeVideo.current = true;
              else video.play().catch(() => {});
            }} />
          <Button type="button" className="sound-button" variant="soft" radius="large" disabled={paused} onClick={() => {
            const video = videoRef.current;
            video.muted = !video.muted;
            setMuted(video.muted);
            if (!video.muted && !revealed) video.play().catch(() => {});
          }}>{muted ? 'Включить звук' : 'Выключить звук'}</Button>
        </>
      ) : <img alt="Фото к вопросу" src={imageSource(round.media)} fetchPriority="high" decoding="async"
        onError={() => setError('Фото не загрузилось.')} />}
      <ErrorMessage>{error}</ErrorMessage>
    </div>
  );
}

function RoundOptions({ round, screen, revealed, disabled, visible, selected, onChange, imageSource }) {
  const Group = round.multiple ? CheckboxCards : RadioCards;
  const options = round.answers.map((text, index) => {
    const correct = revealed && round.correct.includes(index);
    const photo = round.answerPhotos?.[index];
    const hidden = !visible.includes(index);
    const labelId = `option-${index}`;
    const content = (
      <>
        <Badge className="option-letter" color={correct ? 'green' : 'violet'} radius="large" aria-hidden="true">{letters[index]}</Badge>
        {photo ? <img className="option-content" id={labelId} src={imageSource(photo)} decoding="async" alt={`Вариант ${letters[index]}`} />
          : <Text className="option-content" id={labelId} weight="medium">{text}</Text>}
        {correct && <Badge className="answer-badge" color="green" radius="full">Верно</Badge>}
      </>
    );
    return (
      <div key={index} data-index={index} hidden={hidden} className={`game-answer${correct ? ' correct-answer' : ''}`}>
        {screen ? <Card size="1" className="answer-card">{content}</Card>
          : <Group.Item value={String(index)} disabled={hidden} aria-labelledby={labelId} className="answer-card">{content}</Group.Item>}
      </div>
    );
  });

  if (screen) return <div className="question-answers" id="round-answers">{options}</div>;
  return (
    <Group.Root size="1" className="question-answers" id="round-answers" aria-label="Варианты ответа" disabled={disabled}
      value={round.multiple ? selected.map(String) : String(selected[0] ?? '')}
      onValueChange={value => onChange(round.multiple ? value.map(Number) : [Number(value)])}>
      {options}
    </Group.Root>
  );
}

function OpenAnswer({ round, revealed, canAnswer, disabled, preparingPhoto, visible, response, onChange, onError, imageSource }) {
  const { answerMode, referenceText, referencePhoto } = round;
  return (
    <div id="round-answers" className="question-answers">
      <div className="open-answer" data-index={0} hidden={!visible.includes(0)}>
        {revealed ? (
          <>
            {referenceText && <Text as="p" weight="bold">{referenceText}</Text>}
            {referencePhoto && <img src={imageSource(referencePhoto)} decoding="async" alt="Фото правильного ответа" />}
            {answerMode === 'text' && round.response && (
              <Text as="p" size="2" color="gray">Твой ответ — {round.response}</Text>
            )}
          </>
        ) : canAnswer && (answerMode === 'text' ? (
          <TextField.Root aria-label="Твой ответ" placeholder="Напиши ответ" radius="large"
            autoComplete="off" maxLength={maxOpenAnswerLength} value={response ?? ''} disabled={disabled}
            onChange={event => onChange(event.target.value)} />
        ) : (
          <>
            <FileButton className="player-photo-button" accept={formats.photo.accept} disabled={disabled}
              aria-label="Прикрепить фото ответа" aria-describedby="photo-answer-hint" onChange={event => {
                const [file] = event.currentTarget.files;
                event.currentTarget.value = '';
                if (!file) return;
                if (!file.size || file.size > formats.photo.maxBytes) {
                  onError(`Проверь размер файла. ${formats.photo.description}.`);
                  return;
                }
                onChange(file);
              }}>{response ? 'Заменить фото' : 'Прикрепить фото'}</FileButton>
            <Text as="p" id="photo-answer-hint" size="2" color="gray" role="status">
              {preparingPhoto ? 'Готовим фото…' : response?.name ?? formats.photo.description}
            </Text>
          </>
        ))}
      </div>
    </div>
  );
}

function measureRound(panel, text, visual) {
  const content = panel.querySelector('.round-content');
  const heading = content.querySelector('#round-question');
  const media = content.querySelector('.round-visual');
  const options = content.querySelector('.round-options');
  const navigation = panel.querySelector('.round-navigation');
  const rows = [...options.querySelector('#round-answers').children];
  const choices = rows.map(row => Number(row.dataset.index));
  const full = { text, visual, choices, title: 'Вопрос' };
  const question = { text, visual, title: 'Вопрос' };
  const originalText = heading.firstChild.data;
  const originalClass = content.className;

  function show({ text, visual, choices = [] }) {
    heading.hidden = !text;
    if (text) heading.firstChild.data = text;
    media.hidden = !visual;
    content.classList.toggle('media-only', Boolean(visual && !text));
    options.hidden = !choices.length;
    showOnly(rows, choices.map(index => rows[index]));
  }

  return measureHidden([navigation, heading, media, options, ...rows], () => {
    try {
      navigation.hidden = true;
      content.classList.remove('paged');
      show(full);
      const fits = () => containsContent(content);
      if (fits()) return [full];
      navigation.hidden = false;
      content.classList.add('paged');
      content.style.setProperty('--round-space', `${content.clientHeight}px`);
      show(question);
      const pages = fits() ? [question] : splitQuestion(text, part => {
        show({ text: part });
        return fits();
      }).map(text => ({ text, title: 'Вопрос' }));
      if (visual && pages[0] !== question) pages.push({ visual, title: 'Медиа' });
      const answers = packPages(choices, group => show({ choices: group }), fits);
      return [...pages, ...answers.map(choices => ({ choices, title: 'Ответы' }))];
    } finally {
      heading.firstChild.data = originalText;
      content.className = originalClass;
    }
  });
}

export function Round({ snapshot, screen, preview, pending, submit, onReveal, connection, playSound, imageSource }) {
  const { phase, round, players, pausedAt } = snapshot.state;
  const paused = pausedAt != null;
  const fullText = questionText(round);
  const revealed = phase === 'reveal';
  const { answerMode } = round;
  const submitted = answerMode ? round.response : round.selected;
  const canAnswer = !screen && !revealed && !submitted;
  const seconds = useSeconds(snapshot);
  const lastTick = useRef(6);
  const [selection, setSelection] = useState([]);
  const [response, setResponse] = useState(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [failure, setFailure] = useState('');
  const panel = useRef(null);
  const [layout, setLayout] = useState(null);
  const [index, setIndex] = useState(0);
  const revealMeasured = useRef(false);
  const optionIndexes = answerMode ? [0] : round.answers.map((_, index) => index);
  const pages = layout ?? [{ text: fullText, visual: Boolean(round.media), choices: optionIndexes }];
  const page = Math.min(index, pages.length - 1);
  const { text, visual, choices = [], title } = pages[page];
  const revealHint = answerMode === 'photo' && !round.referencePhoto ? 'Приём фотоответов завершён'
    : answerMode ? 'Правильный ответ' : 'Правильные ответы';
  const answerHint = answerMode === 'photo' ? 'Ответь фотографией' : answerMode === 'text' ? 'Ответь текстом'
    : round.multiple ? 'Выберите все подходящие варианты' : 'Выберите один вариант';
  const hint = revealed ? revealHint : !screen && submitted ? 'Ответ принят. Ждём остальных.' : answerHint;
  const ready = answerMode === 'text' ? Boolean(response?.trim()) : answerMode === 'photo' ? Boolean(response) : selection.length > 0;

  useFit(panel, JSON.stringify([phase, hint, failure, connection]), () => {
    if (panel.current.querySelector('.open-answer .rt-TextFieldInput:focus')) return;
    const next = measureRound(panel.current, fullText, Boolean(round.media));
    setLayout(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    const correctPage = revealed && !revealMeasured.current
      ? next.findIndex(entry => entry.choices?.includes(answerMode ? 0 : round.correct[0])) : -1;
    if (revealed) revealMeasured.current = true;
    setIndex(current => correctPage >= 0 ? correctPage : Math.min(current, next.length - 1));
  });

  useEffect(() => {
    if (preview && !revealed && seconds === 0) onReveal(null);
  }, [preview, revealed, seconds, onReveal]);

  useEffect(() => {
    if (screen && !paused && phase === 'question' && seconds > 0 && seconds < lastTick.current) {
      lastTick.current = seconds;
      playSound?.(seconds === 1 ? 'lastTick' : 'tick');
    }
  }, [screen, phase, seconds, paused, playSound]);

  async function attachPhoto(file) {
    setPreparingPhoto(true);
    setFailure('');
    try {
      setResponse(await preparePhotoAnswer(file));
    } catch {
      setFailure('Не удалось подготовить фото. Попробуй другую картинку.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function send(event) {
    event.preventDefault();
    if (!canAnswer || paused || pending || preparingPhoto || !seconds || !ready) return;
    if (preview) return onReveal(answerMode === 'photo' ? response : answerMode === 'text' ? response.trim() : selection);
    setFailure('');
    try {
      if (answerMode === 'photo') {
        const data = new FormData();
        data.set('question-id', round.id);
        data.set('photo', response);
        await submit('/answer', data);
      } else {
        await submit('/answer', answerMode === 'text'
          ? { questionId: round.id, responseText: response.trim() } : { questionId: round.id, selected: selection });
      }
    } catch (error) {
      setFailure(error.message);
    }
  }

  const Root = screen ? 'section' : 'form';
  return (
    <Card asChild className="question-card">
      <Root ref={panel} className="viewport-panel" id="round-panel" onSubmit={screen ? undefined : send}>
        <div className="round-heading">
          <Badge variant="surface" color="gray" size="2" id="round-index">Вопрос {round.index} из {round.total}</Badge>
          {screen && <Badge variant="surface" color="gray" size="2" id="answer-count">Ответили {round.answeredCount} из {players.length}</Badge>}
          <Badge className="timer" size="2" radius="large" hidden={preview && revealed && !seconds}>
            <span>{revealed ? 'Дальше через' : 'Осталось'}</span> <b id="timer">{seconds} с</b>
          </Badge>
        </div>
        {round.author && <Text as="p" size="2" color="gray" className="round-author">Автор — <strong>{round.author}</strong></Text>}
        <div className={`round-content${pages.length > 1 ? ' paged' : ''}${visual && !text ? ' media-only' : ''}`}>
          <Heading as="h1" className="question-text" id="round-question" hidden={!text}>{text ?? fullText}</Heading>
          <div className="round-visual" hidden={!visual}>
            <RoundMedia round={round} revealed={revealed} snapshot={snapshot} imageSource={imageSource} />
          </div>
          <div className="round-options" hidden={!choices.length}>
            <Text as="p" size="2" weight="medium" className="round-hint">{hint}</Text>
            {answerMode ? <OpenAnswer round={round} revealed={revealed} canAnswer={canAnswer} imageSource={imageSource}
                disabled={paused || pending || preparingPhoto || !seconds} preparingPhoto={preparingPhoto}
                visible={choices} response={response} onError={setFailure}
                onChange={answerMode === 'photo' ? attachPhoto : value => { setResponse(value); setFailure(''); }} />
              : <RoundOptions round={round} screen={screen} revealed={revealed} disabled={!canAnswer || paused || !seconds} imageSource={imageSource}
                visible={choices} selected={round.selected ?? selection} onChange={setSelection} />}
          </div>
        </div>
        <div className="round-footer">
          {canAnswer && <ErrorMessage id="answer-error">{failure}</ErrorMessage>}
          <PageNavigation className="round-navigation" label="Страницы вопроса" page={page} total={pages.length} title={title} onChange={setIndex} />
          {!screen && <Button type="submit" className="game-submit" radius="large" id="send-answer" hidden={!canAnswer}
                disabled={!canAnswer || paused || pending || preparingPhoto || !seconds || !ready}>Ответить</Button>}
        </div>
      </Root>
    </Card>
  );
}
