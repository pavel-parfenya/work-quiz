'use client';

import { SegmentedControl, Text, TextArea } from '@radix-ui/themes';
import { isQuestionFormat } from '@work-quiz/shared';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { QuestionDraft } from '@/lib/question-draft';
import { EditorSelect } from './EditorSelect';
import {
  BACKGROUND_OPTIONS,
  invalidFieldProps,
  QUESTION_FORMAT_OPTIONS,
} from './form-options';
import { UploadField } from './UploadField';

export interface QuestionPromptSectionProps {
  draft: QuestionDraft;
  mobile: boolean;
  hidden: boolean;
  errorFor: (id: string) => string;
  onUpdate: (patch: Partial<QuestionDraft>) => void;
}

export function QuestionPromptSection({
  draft,
  mobile,
  hidden,
  errorFor,
  onUpdate,
}: QuestionPromptSectionProps) {
  const { format, text, media, background, backgroundPhoto } = draft;
  const hasMedia = format !== 'text';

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
                onUpdate({ format: next, media: null, videoDurationMs: 0 });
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
        <UploadField
          key={format}
          id="question-media"
          label="Файл вопроса"
          title="Прикрепить файл"
          format={format}
          file={media}
          validation={errorFor('question-media')}
          onChange={nextMedia => onUpdate({ media: nextMedia, videoDurationMs: 0 })}
          onDuration={nextDuration => onUpdate({ videoDurationMs: nextDuration })}
        />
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
