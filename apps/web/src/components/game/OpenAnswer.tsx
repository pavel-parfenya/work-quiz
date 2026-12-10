'use client';

import { Text, TextField } from '@radix-ui/themes';
import { formats, maxOpenAnswerLength, type RoundView } from '@work-quiz/shared';
import { FileButton } from '@/components/common/FileButton';
import type { ImageSourceResolver } from '@/hooks/use-round-images';

export interface OpenAnswerProps {
  round: RoundView;
  revealed: boolean;
  canAnswer: boolean;
  disabled: boolean;
  preparingPhoto: boolean;
  visible: readonly number[];
  textResponse: string;
  photoResponse: File | null;
  onTextChange: (value: string) => void;
  onPhotoSelect: (file: File) => void;
  onError: (message: string) => void;
  imageSource: ImageSourceResolver;
}

export function OpenAnswer({
  round,
  revealed,
  canAnswer,
  disabled,
  preparingPhoto,
  visible,
  textResponse,
  photoResponse,
  onTextChange,
  onPhotoSelect,
  onError,
  imageSource,
}: OpenAnswerProps) {
  const { answerMode, referenceText, referencePhoto } = round;

  return (
    <div id="round-answers" className="question-answers">
      <div className="open-answer" data-index={0} hidden={!visible.includes(0)}>
        {revealed ? (
          <>
            {referenceText && (
              <Text as="p" weight="bold">
                {referenceText}
              </Text>
            )}
            {referencePhoto && (
              <img
                src={imageSource(referencePhoto)}
                decoding="async"
                alt="Фото правильного ответа"
              />
            )}
            {answerMode === 'text' && typeof round.response === 'string' && round.response && (
              <Text as="p" size="2" color="gray">
                Твой ответ — {round.response}
              </Text>
            )}
          </>
        ) : (
          canAnswer &&
          (answerMode === 'text' ? (
            <TextField.Root
              aria-label="Твой ответ"
              placeholder="Напиши ответ"
              radius="large"
              autoComplete="off"
              maxLength={maxOpenAnswerLength}
              value={textResponse}
              disabled={disabled}
              onChange={event => onTextChange(event.target.value)}
            />
          ) : (
            <>
              <FileButton
                className="player-photo-button"
                accept={formats.photo.accept}
                disabled={disabled}
                aria-label="Прикрепить фото ответа"
                aria-describedby="photo-answer-hint"
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) return;
                  if (!file.size || file.size > (formats.photo.sourceMaxBytes ?? formats.photo.maxBytes)) {
                    onError(`Проверь размер файла. ${formats.photo.description}.`);
                    return;
                  }
                  onPhotoSelect(file);
                }}
              >
                {photoResponse ? 'Заменить фото' : 'Прикрепить фото'}
              </FileButton>
              <Text as="p" id="photo-answer-hint" size="2" color="gray" role="status">
                {preparingPhoto ? 'Готовим фото…' : photoResponse?.name ?? formats.photo.description}
              </Text>
            </>
          ))
        )}
      </div>
    </div>
  );
}
