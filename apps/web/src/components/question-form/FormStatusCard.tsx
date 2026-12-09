'use client';

import { Badge, Button, Card, Flex, Heading } from '@radix-ui/themes';
import type { Ref } from 'react';

export interface FormStatusCardProps {
  closed: boolean;
  hidden: boolean;
  author: string;
  titleId: string;
  titleRef: Ref<HTMLHeadingElement>;
  onAddAnother: () => void;
  onShowQuestions: () => void;
}

export function FormStatusCard({
  closed,
  hidden,
  author,
  titleId,
  titleRef,
  onAddAnother,
  onShowQuestions,
}: FormStatusCardProps) {
  return (
    <Card className="panel success" hidden={hidden} id={closed ? 'collection-closed' : 'success'}>
      {!closed && (
        <Badge className="success-mark" color="green" radius="full" aria-hidden="true">
          ✓
        </Badge>
      )}
      <Heading as="h2" size="6" id={titleId} ref={titleRef} tabIndex={-1}>
        {closed ? 'Приём вопросов закрыт' : 'Вопрос принят!'}
      </Heading>
      <p className="saved-author">
        {closed ? (
          'Квиз уже начался.'
        ) : (
          <>
            Автор вопроса — <strong>{author}</strong>
          </>
        )}
      </p>
      <Flex gap="2" wrap="wrap" className="question-library-actions">
        {!closed && (
          <Button type="button" radius="large" id="send-another" onClick={onAddAnother}>
            Добавить ещё вопрос
          </Button>
        )}
        <Button type="button" variant="surface" color="gray" radius="large" onClick={onShowQuestions}>
          Мои вопросы
        </Button>
      </Flex>
    </Card>
  );
}
