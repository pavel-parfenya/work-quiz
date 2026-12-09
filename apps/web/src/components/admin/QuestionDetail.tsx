'use client';

import { Badge, Card, Heading, Text } from '@radix-ui/themes';
import {
  backgroundLabels,
  formatVideoTimestamp,
  questionFormatLabels,
  type PublicQuestion,
} from '@work-quiz/shared';
import { QuestionDate } from './QuestionDate';

function adminQuestionTitle(question: PublicQuestion): string {
  return question.text || (question.format === 'video' ? 'Видеовопрос' : 'Фотовопрос');
}

export interface QuestionDetailProps {
  question: PublicQuestion;
}

export function QuestionDetail({ question }: QuestionDetailProps) {
  const attachment = (filename: string): string =>
    `/admin/api/questions/${question.id}/media/${encodeURIComponent(filename)}`;
  const { openAnswer } = question;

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
          <Heading as="h2" size="5">
            {openAnswer ? 'Свободный ответ' : 'Варианты ответа'}
          </Heading>
          {openAnswer ? (
            <div className="admin-answer">
              <Text as="p" m="0" weight="medium">
                {openAnswer.type === 'text' ? 'Правильный ответ' : 'Ответ фотографией'}
              </Text>
              {openAnswer.text && (
                <Text as="p" m="0">
                  {openAnswer.text}
                </Text>
              )}
              {openAnswer.photo && (
                <img src={attachment(openAnswer.photo)} alt="Фото правильного ответа" />
              )}
            </div>
          ) : (
            <ol>
              {question.answers.map(({ text, photo, correct }, index) => (
                <li className="admin-answer" key={index}>
                  <div className="admin-answer-content">
                    {photo ? <img src={attachment(photo)} alt={`Вариант ${index + 1}`} /> : text}
                    {correct && (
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
