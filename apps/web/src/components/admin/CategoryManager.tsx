'use client';

import { Badge, Button, Card, Flex, Text, TextField } from '@radix-ui/themes';
import {
  defaultQuestionCategory,
  maxCategoryLength,
  normalizeCategoryName,
  type AdminCategoryCreateResponse,
  type CategoriesResponse,
} from '@work-quiz/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { adminRequest, ApiError } from '@/lib/api-client';

export interface CategoryManagerProps {
  onSessionExpired: () => void;
}

export function CategoryManager({ onSessionExpired }: CategoryManagerProps) {
  const [categories, setCategories] = useState<string[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError('');
      try {
        const result = await adminRequest<CategoriesResponse>('/categories', { signal });
        if (!signal?.aborted) setCategories(result.categories);
      } catch (reason) {
        if (signal?.aborted) return;
        if (reason instanceof ApiError && reason.status === 401) {
          onSessionExpired();
          return;
        }
        setError(
          reason instanceof Error && reason.message
            ? reason.message
            : 'Не удалось загрузить категории.',
        );
      }
    },
    [onSessionExpired],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function addCategory(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const normalized = normalizeCategoryName(name);
    if (busy || !normalized) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await adminRequest<AdminCategoryCreateResponse>('/categories', {
        method: 'POST',
        body: { name: normalized },
      });
      setCategories(result.categories);
      setName('');
      setNotice(`Категория «${result.category}» добавлена.`);
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 401) {
        onSessionExpired();
        return;
      }
      setError(
        reason instanceof Error && reason.message
          ? reason.message
          : 'Не удалось добавить категорию.',
      );
    } finally {
      setBusy(false);
    }
  }

  let status = `По умолчанию — ${defaultQuestionCategory}. Новые категории сразу доступны в форме вопроса.`;
  if (categories === null) status = error ? '' : 'Загружаем категории…';
  if (busy) status = 'Добавляем…';

  return (
    <Card className="panel admin-categories">
      <div className="admin-organizer-code-header">
        <div>
          <Text as="label" htmlFor="admin-category-name" size="3" weight="bold">
            Категории вопросов
          </Text>
          <Text
            as="span"
            id="admin-categories-status"
            className="admin-activation-status"
            size="2"
            color="gray"
            role="status"
          >
            {status}
          </Text>
        </div>
        <form
          className="admin-organizer-code-form"
          onSubmit={event => {
            void addCategory(event);
          }}
        >
          <TextField.Root
            id="admin-category-name"
            className="admin-organizer-code-input"
            aria-describedby="admin-categories-status"
            radius="large"
            size="2"
            value={name}
            onChange={event => {
              setName(event.target.value);
              if (notice) setNotice('');
              if (error) setError('');
            }}
            placeholder="Новая категория"
            maxLength={maxCategoryLength}
            disabled={busy}
          />
          <Button
            type="submit"
            size="2"
            radius="large"
            disabled={busy || !normalizeCategoryName(name)}
          >
            {busy ? 'Добавляем…' : 'Добавить'}
          </Button>
        </form>
      </div>
      {categories && categories.length > 0 && (
        <Flex wrap="wrap" gap="2" className="admin-category-list" aria-label="Существующие категории">
          {categories.map(category => (
            <Badge
              key={category}
              size="2"
              radius="full"
              color={category === defaultQuestionCategory ? 'violet' : 'gray'}
              variant={category === defaultQuestionCategory ? 'solid' : 'soft'}
            >
              {category === defaultQuestionCategory ? `${category} (по умолчанию)` : category}
            </Badge>
          ))}
        </Flex>
      )}
      {notice && (
        <Text as="p" size="2" m="0" className="admin-reset-notice" role="status">
          {notice}
        </Text>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      {categories === null && error && (
        <Button
          type="button"
          size="2"
          variant="soft"
          onClick={() => {
            void load();
          }}
        >
          Повторить
        </Button>
      )}
    </Card>
  );
}
