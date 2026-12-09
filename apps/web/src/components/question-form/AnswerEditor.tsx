'use client';

import { Card, Checkbox, Flex, IconButton, Text, TextField } from '@radix-ui/themes';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { AnswerDraft } from '@/lib/question-draft';
import { EditorSelect } from './EditorSelect';
import {
  ANSWER_PLACEHOLDERS,
  ANSWER_TYPE_OPTIONS,
  invalidFieldProps,
  type FieldValidation,
} from './form-options';
import { UploadField } from './UploadField';

export interface AnswerEditorProps {
  answer: AnswerDraft;
  index: number;
  mobile: boolean;
  removable: boolean;
  onChange: (patch: Partial<AnswerDraft>) => void;
  onRemove: () => void;
  validation: FieldValidation | null;
}

export function AnswerEditor({
  answer,
  index,
  mobile,
  removable,
  onChange,
  onRemove,
  validation,
}: AnswerEditorProps) {
  const number = index + 1;
  const textId = `answer-text-${answer.id}`;
  const photoId = `answer-photo-${answer.id}`;
  const correctId = `answer-correct-${answer.id}`;
  const errorFor = (id: string): string => (validation?.id === id ? validation.message : '');

  return (
    <Card className="answer" size="1">
      <Flex className="answer-heading" align="center" justify="between" gap="2">
        <Text id={`answer-title-${answer.id}`} tabIndex={-1} size="2" weight="bold">
          Вариант {number}
        </Text>
        <Flex align="center" gap="1">
          <EditorSelect
            mobile={mobile}
            id={`answer-type-${answer.id}`}
            label={`Формат варианта ${number}`}
            value={answer.type}
            options={ANSWER_TYPE_OPTIONS}
            onChange={type => onChange({ type })}
            size="1"
          />
          {removable && (
            <IconButton
              type="button"
              className="remove-answer"
              variant="ghost"
              color="gray"
              radius="large"
              aria-label={`Удалить вариант ${number}`}
              onClick={onRemove}
            >
              ×
            </IconButton>
          )}
        </Flex>
      </Flex>
      {answer.type === 'text' ? (
        <>
          <TextField.Root
            id={textId}
            aria-label={`Текст варианта ${number}`}
            radius="large"
            {...invalidFieldProps(textId, errorFor(textId))}
            enterKeyHint={mobile ? 'done' : undefined}
            maxLength={160}
            required
            value={answer.value}
            onChange={event => onChange({ value: event.target.value })}
            placeholder={ANSWER_PLACEHOLDERS[index] ?? 'Напиши вариант ответа'}
          />
          <ErrorMessage id={`${textId}-error`}>{errorFor(textId)}</ErrorMessage>
        </>
      ) : (
        <UploadField
          id={photoId}
          label={`Картинка варианта ${number}`}
          format="photo"
          validation={errorFor(photoId)}
          file={answer.photo}
          onChange={photo => onChange({ photo })}
        />
      )}
      <Text as="label" className="answer-correct" size="2" weight="medium">
        <Checkbox
          id={correctId}
          aria-label={`Вариант ${number} правильный`}
          {...invalidFieldProps(correctId, errorFor(correctId))}
          checked={answer.correct}
          onCheckedChange={checked => onChange({ correct: checked === true })}
        />
        Верный ответ
      </Text>
      <ErrorMessage id={`${correctId}-error`}>{errorFor(correctId)}</ErrorMessage>
    </Card>
  );
}
