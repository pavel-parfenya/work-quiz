'use client';

import { Badge, Card, CheckboxCards, RadioCards, Text } from '@radix-ui/themes';
import type { RoundView } from '@work-quiz/shared';
import type { ImageSourceResolver } from '@/hooks/use-round-images';

const LETTERS = ['А', 'Б', 'В', 'Г', 'Д', 'Е'] as const;

export interface RoundOptionsProps {
  round: RoundView;
  screen: boolean;
  revealed: boolean;
  disabled: boolean;
  visible: readonly number[];
  selected: readonly number[];
  onChange: (next: number[]) => void;
  imageSource: ImageSourceResolver;
}

export function RoundOptions({
  round,
  screen,
  revealed,
  disabled,
  visible,
  selected,
  onChange,
  imageSource,
}: RoundOptionsProps) {
  function renderOptionContent(text: string, index: number, correct: boolean) {
    const photo = round.answerPhotos?.[index];
    const labelId = `option-${index}`;
    const letter = LETTERS[index] ?? String(index + 1);
    return (
      <>
        <Badge
          className="option-letter"
          color={correct ? 'green' : 'violet'}
          radius="large"
          aria-hidden="true"
        >
          {letter}
        </Badge>
        {photo ? (
          <img
            className="option-content"
            id={labelId}
            src={imageSource(photo)}
            decoding="async"
            alt={`Вариант ${letter}`}
          />
        ) : (
          <Text className="option-content" id={labelId} weight="medium">
            {text}
          </Text>
        )}
        {correct && (
          <Badge className="answer-badge" color="green" radius="full">
            Верно
          </Badge>
        )}
      </>
    );
  }

  if (screen) {
    return (
      <div className="question-answers" id="round-answers">
        {round.answers.map((text, index) => {
          const correct = Boolean(revealed && round.correct?.includes(index));
          const hidden = !visible.includes(index);
          return (
            <div
              key={index}
              data-index={index}
              hidden={hidden}
              className={`game-answer${correct ? ' correct-answer' : ''}`}
            >
              <Card size="1" className="answer-card">
                {renderOptionContent(text, index, correct)}
              </Card>
            </div>
          );
        })}
      </div>
    );
  }

  if (round.multiple) {
    return (
      <CheckboxCards.Root
        size="1"
        className="question-answers"
        id="round-answers"
        aria-label="Варианты ответа"
        disabled={disabled}
        value={selected.map(String)}
        onValueChange={values => onChange(values.map(Number))}
      >
        {round.answers.map((text, index) => {
          const correct = Boolean(revealed && round.correct?.includes(index));
          const hidden = !visible.includes(index);
          return (
            <div
              key={index}
              data-index={index}
              hidden={hidden}
              className={`game-answer${correct ? ' correct-answer' : ''}`}
            >
              <CheckboxCards.Item
                value={String(index)}
                disabled={hidden}
                aria-labelledby={`option-${index}`}
                className="answer-card"
              >
                {renderOptionContent(text, index, correct)}
              </CheckboxCards.Item>
            </div>
          );
        })}
      </CheckboxCards.Root>
    );
  }

  return (
    <RadioCards.Root
      size="1"
      className="question-answers"
      id="round-answers"
      aria-label="Варианты ответа"
      disabled={disabled}
      value={selected[0] !== undefined ? String(selected[0]) : ''}
      onValueChange={value => onChange([Number(value)])}
    >
      {round.answers.map((text, index) => {
        const correct = Boolean(revealed && round.correct?.includes(index));
        const hidden = !visible.includes(index);
        return (
          <div
            key={index}
            data-index={index}
            hidden={hidden}
            className={`game-answer${correct ? ' correct-answer' : ''}`}
          >
            <RadioCards.Item
              value={String(index)}
              disabled={hidden}
              aria-labelledby={`option-${index}`}
              className="answer-card"
            >
              {renderOptionContent(text, index, correct)}
            </RadioCards.Item>
          </div>
        );
      })}
    </RadioCards.Root>
  );
}
