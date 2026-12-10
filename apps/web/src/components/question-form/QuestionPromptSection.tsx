'use client';

import { Checkbox, SegmentedControl, Text, TextArea, TextField } from '@radix-ui/themes';
import { formatVideoTimestamp, isQuestionFormat } from '@work-quiz/shared';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { QuestionDraft } from '@/lib/question-draft';
import { CategoryField } from './CategoryField';
import { EditorSelect } from './EditorSelect';
import {
  BACKGROUND_OPTIONS,
  invalidFieldProps,
  QUESTION_FORMAT_OPTIONS,
} from './form-options';
import { UploadField } from './UploadField';

export interface QuestionPromptSectionProps {
  draft: QuestionDraft;
  categories: readonly string[];
  mobile: boolean;
  hidden: boolean;
  errorFor: (id: string) => string;
  onUpdate: (patch: Partial<QuestionDraft>) => void;
}

export function QuestionPromptSection({
  draft,
  categories,
  mobile,
  hidden,
  errorFor,
  onUpdate,
}: QuestionPromptSectionProps) {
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
  } = draft;
  const hasMedia = format !== 'text';
  const pauseError = errorFor('video-pause-at');

  return (
    <div className="question-step" id="editor-question" hidden={hidden}>
      <div className="question-fields">
        <fieldset>
          <legend id="format-label">Формат вопроса</legend>
          <SegmentedControl.Root
            className="format-choices"
            radius="large"
            aria-labelledby="format-label"
            value={format}
            onValueChange={next => {
              if (isQuestionFormat(next)) {
                onUpdate({
                  format: next,
                  media: null,
                  separateAnswerMedia: false,
                  answerMedia: null,
                  videoDurationMs: 0,
                  videoPauseAt: '',
                });
              }
            }}
          >
            {QUESTION_FORMAT_OPTIONS.map(([value, name]) => (
              <SegmentedControl.Item key={value} value={value}>
                {name}
              </SegmentedControl.Item>
            ))}
          </SegmentedControl.Root>
        </fieldset>
        <CategoryField
          value={category}
          categories={categories}
          mobile={mobile}
          error={errorFor('question-category')}
          onChange={nextCategory => onUpdate({ category: nextCategory })}
        />
        <div className="question-field">
          <Text as="label" size="2" weight="medium" htmlFor="question">
            {hasMedia ? 'Подпись к вопросу (необязательно)' : 'Текст вопроса'}
          </Text>
          <TextArea
            id="question"
            radius="large"
            rows={mobile ? 4 : 2}
            maxLength={500}
            required={!hasMedia}
            value={text}
            {...invalidFieldProps('question', errorFor('question'))}
            onChange={event => onUpdate({ text: event.target.value })}
            placeholder={
              hasMedia ? 'Что происходит в кадре?' : 'Какой статус у задачи «до Нового года»?'
            }
          />
          <ErrorMessage id="question-error">{errorFor('question')}</ErrorMessage>
        </div>
      </div>
      {format !== 'text' && (
        <div className="question-media-fields">
          <UploadField
            key={format}
            id="question-media"
            label={format === 'photo' && separateAnswerMedia ? 'Фото вопроса' : 'Файл вопроса'}
            title={
              format === 'photo' && separateAnswerMedia
                ? 'Прикрепить фото вопроса'
                : 'Прикрепить файл'
            }
            format={format}
            file={media}
            validation={errorFor('question-media')}
            onChange={nextMedia => onUpdate({ media: nextMedia, videoDurationMs: 0 })}
            onDuration={nextDuration => onUpdate({ videoDurationMs: nextDuration })}
          />
          {format === 'photo' && (
            <>
              <Text as="label" className="answer-media-toggle" size="2" weight="medium">
                <Checkbox
                  id="separate-answer-media"
                  checked={separateAnswerMedia}
                  onCheckedChange={checked =>
                    onUpdate({ separateAnswerMedia: checked === true })
                  }
                />
                Фото вопроса и ответа отличаются
              </Text>
              {separateAnswerMedia && (
                <UploadField
                  id="question-answer-media"
                  label="Фото ответа"
                  title="Прикрепить фото ответа"
                  format="photo"
                  file={answerMedia}
                  validation={errorFor('question-answer-media')}
                  onChange={nextAnswerMedia => onUpdate({ answerMedia: nextAnswerMedia })}
                />
              )}
            </>
          )}
        </div>
      )}
      {format === 'video' && (
        <div className="video-pause-field">
          <Text as="label" size="2" weight="medium" htmlFor="video-pause-at">
            Пауза до ответа (необязательно)
          </Text>
          <TextField.Root
            id="video-pause-at"
            radius="large"
            maxLength={10}
            placeholder="00:15"
            aria-invalid={pauseError ? true : undefined}
            aria-describedby={
              pauseError ? 'video-pause-at-hint video-pause-at-error' : 'video-pause-at-hint'
            }
            enterKeyHint={mobile ? 'done' : undefined}
            value={videoPauseAt}
            onChange={event => onUpdate({ videoPauseAt: event.target.value })}
          />
          <Text as="p" size="1" color="gray" id="video-pause-at-hint" className="hint">
            {videoDurationMs > 0
              ? `Видео дойдёт до этого момента в вопросе и продолжится при ответе (длительность ${formatVideoTimestamp(videoDurationMs)}).`
              : 'Формат ММ:СС, например 00:15. Если оставить пустым, видео проиграется целиком.'}
          </Text>
          <ErrorMessage id="video-pause-at-error">{pauseError}</ErrorMessage>
        </div>
      )}
      <div>
        <div className="background-field">
          <Text as="label" size="2" weight="medium" htmlFor="background">
            Фон вопроса
          </Text>
          <EditorSelect
            mobile={mobile}
            id="background"
            value={background}
            options={BACKGROUND_OPTIONS}
            onChange={nextBackground => onUpdate({ background: nextBackground })}
          />
        </div>
        {background === 'photo' && (
          <UploadField
            id="background-media"
            label="Картинка для фона"
            format="photo"
            file={backgroundPhoto}
            validation={errorFor('background-media')}
            onChange={nextPhoto => onUpdate({ backgroundPhoto: nextPhoto })}
          />
        )}
      </div>
    </div>
  );
}
