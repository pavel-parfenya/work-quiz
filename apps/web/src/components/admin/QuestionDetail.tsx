'use client';

import { Badge, Card, Heading, Switch, Text } from '@radix-ui/themes';
import {
  backgroundLabels,
  formatVideoTimestamp,
  questionFormatLabels,
  type PublicQuestion,
} from '@work-quiz/shared';
import { useState } from 'react';
import { QuestionDate } from './QuestionDate';

function adminQuestionTitle(question: PublicQuestion): string {
  return question.text || (question.format === 'video' ? 'Видеовопрос' : 'Фотовопрос');
}

export interface QuestionDetailProps {
  question: PublicQuestion;
}

export function QuestionDetail({ question }: QuestionDetailProps) {
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const attachment = (filename: string): string =>
    `/admin/api/questions/${question.id}/media/${encodeURIComponent(filename)}`;
  const { openAnswer } = question;
  const hasRevealableOpenAnswer = Boolean(openAnswer?.text || openAnswer?.photo || question.answerMedia);

  return (
    <>
      <a className="admin-back" href="/admin">
        ← Все вопросы
      </a>
      <Card className="panel admin-detail">
        <Heading as="h1" size="7">
          {adminQuestionTitle(question)}
        </Heading>
        <dl className="admin-question-meta">
          <div>
            <dt>Формат</dt>
            <dd>{questionFormatLabels[question.format]}</dd>
          </div>
          {question.author && (
            <div>
              <dt>Автор</dt>
              <dd>{question.author}</dd>
            </div>
          )}
          <div>
            <dt>Добавлен</dt>
            <dd>
              <QuestionDate submittedAt={question.submittedAt} />
            </dd>
          </div>
          <div>
            <dt>Фон</dt>
            <dd>{backgroundLabels[question.background ?? 'grid']}</dd>
          </div>
          {question.format === 'photo' && question.answerMedia && (
            <div>
              <dt>Фото ответа</dt>
              <dd>Отдельное</dd>
            </div>
          )}
          {question.format === 'video' && question.videoPauseAtMs != null && (
            <div>
              <dt>Пауза до ответа</dt>
              <dd>{formatVideoTimestamp(question.videoPauseAtMs)}</dd>
            </div>
          )}
        </dl>
        {question.media &&
          (question.format === 'video' ? (
            <video
              src={attachment(question.media)}
              controls
              playsInline
              preload="metadata"
              aria-label="Видео вопроса"
            />
          ) : (
            <img src={attachment(question.media)} alt="Фото вопроса" />
          ))}
        {question.backgroundPhoto && (
          <img src={attachment(question.backgroundPhoto)} alt="Фото фона вопроса" />
        )}
        <section className="admin-answers">
          <div className="admin-answers-header">
            <Heading as="h2" size="5">
              {openAnswer ? 'Свободный ответ' : 'Варианты ответа'}
            </Heading>
            {(!openAnswer || hasRevealableOpenAnswer) && (
              <label className="admin-answer-toggle" htmlFor="admin-show-correct">
                <Text as="span" size="2" color="gray">
                  Показывать правильный ответ
                </Text>
                <Switch
                  id="admin-show-correct"
                  size="2"
                  checked={showCorrectAnswer}
                  onCheckedChange={setShowCorrectAnswer}
                />
              </label>
            )}
          </div>
          {question.answerMedia && showCorrectAnswer && (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">
                Фото ответа
              </Text>
              <img src={attachment(question.answerMedia)} alt="Фото ответа" />
            </div>
          )}
          {openAnswer ? (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">
                {openAnswer.type === 'text' ? 'Правильный ответ' : 'Ответ фотографией'}
              </Text>
              {showCorrectAnswer ? (
                <>
                  {openAnswer.text && (
                    <Text as="p" m="0">
                      {openAnswer.text}
                    </Text>
                  )}
                  {openAnswer.photo && (
                    <img src={attachment(openAnswer.photo)} alt="Фото правильного ответа" />
                  )}
                </>
              ) : (
                hasRevealableOpenAnswer && (
                  <Text as="p" m="0" color="gray">
                    Правильный ответ скрыт. Включи переключатель выше, чтобы посмотреть.
                  </Text>
                )
              )}
            </div>
          ) : (
            <ol>
              {question.answers.map(({ text, photo, correct }, index) => (
                <li className="admin-answer" key={index}>
                  <div className="admin-answer-content">
                    {photo ? <img src={attachment(photo)} alt={`Вариант ${index + 1}`} /> : text}
                    {showCorrectAnswer && correct && (
                      <Badge color="green" radius="full">
                        Верный ответ
                      </Badge>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </Card>
    </>
  );
}
