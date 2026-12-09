'use client';

import { Button, Text, TextField } from '@radix-ui/themes';
import { maxAnswers, maxOpenAnswerLength } from '@work-quiz/shared';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import type { QuestionDraft } from '@/lib/question-draft';
import { AnswerEditor } from './AnswerEditor';
import { EditorSelect } from './EditorSelect';
import { ANSWER_MODE_OPTIONS, invalidFieldProps, type FieldValidation } from './form-options';
import { UploadField } from './UploadField';

export interface QuestionAnswersSectionProps {
  draft: QuestionDraft;
  mobile: boolean;
  hidden: boolean;
  validation: FieldValidation | null;
  errorFor: (id: string) => string;
  onUpdate: (patch: Partial<QuestionDraft>) => void;
  onAddAnswer: () => void;
  onRemoveAnswer: (index: number) => void;
}

export function QuestionAnswersSection({
  draft,
  mobile,
  hidden,
  validation,
  errorFor,
  onUpdate,
  onAddAnswer,
  onRemoveAnswer,
}: QuestionAnswersSectionProps) {
  const { answerMode, referenceText, referencePhoto, answers } = draft;

  return (
    <div className="question-step" id="editor-answers" hidden={hidden}>
      <div className="background-field">
        <Text as="label" size="2" weight="medium" htmlFor="answer-mode">
          Как игрок отвечает
        </Text>
        <EditorSelect
          mobile={mobile}
          id="answer-mode"
          value={answerMode}
          options={ANSWER_MODE_OPTIONS}
          onChange={nextMode => onUpdate({ answerMode: nextMode })}
        />
      </div>
      {answerMode === 'text' && (
        <div className="reference-field">
          <Text as="label" size="2" weight="medium" htmlFor="reference-text">
            Правильный ответ
          </Text>
          <TextField.Root
            id="reference-text"
            radius="large"
            maxLength={maxOpenAnswerLength}
            required
            {...invalidFieldProps('reference-text', errorFor('reference-text'))}
            enterKeyHint={mobile ? 'done' : undefined}
            value={referenceText}
            onChange={event => onUpdate({ referenceText: event.target.value })}
          />
          <ErrorMessage id="reference-text-error">{errorFor('reference-text')}</ErrorMessage>
        </div>
      )}
      {answerMode === 'photo' && (
        <div>
          <Text as="p" className="hint" size="2" color="gray">
            После вопроса игроки увидят все фотоответы и проголосуют за лучший. Голосование не влияет
            на общий счёт.
          </Text>
          <UploadField
            id="reference-photo"
            label="Фото правильного ответа (необязательно)"
            title="Фото правильного ответа (необязательно)"
            format="photo"
            file={referencePhoto}
            onChange={nextPhoto => onUpdate({ referencePhoto: nextPhoto })}
          />
          {referencePhoto && (
            <Button
              type="button"
              size="1"
              mt="2"
              variant="ghost"
              color="gray"
              radius="large"
              onClick={() => onUpdate({ referencePhoto: null })}
            >
              Удалить фото правильного ответа
            </Button>
          )}
        </div>
      )}
      {answerMode === 'choices' && (
        <fieldset className="answers">
          <legend>Варианты ответа</legend>
          <Text as="p" className="hint" size="2" color="gray">
            Можно отметить несколько верных вариантов.
          </Text>
          <div id="answer-list">
            {answers.map((answer, index) => (
              <AnswerEditor
                key={answer.id}
                answer={answer}
                index={index}
                mobile={mobile}
                removable={answers.length > 2}
                validation={validation}
                onRemove={() => onRemoveAnswer(index)}
                onChange={patch =>
                  onUpdate({
                    answers: answers.map(row =>
                      row.id === answer.id ? { ...row, ...patch } : row,
                    ),
                  })
                }
              />
            ))}
          </div>
          {answers.length < maxAnswers && (
            <Button type="button" variant="soft" radius="large" id="add-answer" onClick={onAddAnswer}>
              <span aria-hidden="true">+</span> Добавить вариант
            </Button>
          )}
        </fieldset>
      )}
    </div>
  );
}
