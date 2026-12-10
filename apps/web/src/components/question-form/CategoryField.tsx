'use client';

import { Text, TextField } from '@radix-ui/themes';
import { maxCategoryLength } from '@work-quiz/shared';
import { useEffect, useRef, useState } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { EditorSelect } from './EditorSelect';
import { invalidFieldProps } from './form-options';

const CUSTOM_OPTION_KEY = 'new';
const CATEGORY_KEY_PREFIX = 'cat:';

function toOptionKey(name: string): string {
  return `${CATEGORY_KEY_PREFIX}${name}`;
}

export interface CategoryFieldProps {
  value: string;
  categories: readonly string[];
  mobile: boolean;
  error: string;
  onChange: (category: string) => void;
}

export function CategoryField({
  value,
  categories,
  mobile,
  error,
  onChange,
}: CategoryFieldProps) {
  const [creatingCustom, setCreatingCustom] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (creatingCustom) {
      inputRef.current?.focus();
    }
  }, [creatingCustom]);

  const availableCategories =
    !creatingCustom && value && !categories.includes(value) ? [...categories, value] : categories;

  const options: ReadonlyArray<readonly [string, string]> = [
    ...availableCategories.map((name): readonly [string, string] => [toOptionKey(name), name]),
    [CUSTOM_OPTION_KEY, '+ Новая категория'],
  ];

  const selectedKey = creatingCustom ? CUSTOM_OPTION_KEY : toOptionKey(value);

  function handleSelectChange(nextKey: string): void {
    if (nextKey === CUSTOM_OPTION_KEY) {
      setCreatingCustom(true);
      onChange('');
      return;
    }
    if (nextKey.startsWith(CATEGORY_KEY_PREFIX)) {
      setCreatingCustom(false);
      onChange(nextKey.slice(CATEGORY_KEY_PREFIX.length));
    }
  }

  return (
    <div className="category-field">
      <div className="category-field-row">
        <Text as="label" size="2" weight="medium" htmlFor="question-category">
          Категория
        </Text>
        <EditorSelect
          mobile={mobile}
          id={creatingCustom ? 'question-category-select' : 'question-category'}
          label="Категория вопроса"
          value={selectedKey}
          options={options}
          onChange={handleSelectChange}
        />
      </div>
      {creatingCustom && (
        <TextField.Root
          ref={inputRef}
          id="question-category"
          radius="large"
          maxLength={maxCategoryLength}
          required
          placeholder="Название новой категории"
          enterKeyHint={mobile ? 'done' : undefined}
          value={value}
          {...invalidFieldProps('question-category', error)}
          onChange={event => onChange(event.target.value)}
        />
      )}
      <ErrorMessage id="question-category-error">{error}</ErrorMessage>
    </div>
  );
}
