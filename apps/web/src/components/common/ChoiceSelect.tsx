'use client';

import { Button } from '@radix-ui/themes';
import { Select } from 'radix-ui';

export interface ChoiceSelectProps<K extends string = string> {
  id?: string;
  label?: string;
  value: K;
  options: ReadonlyArray<readonly [K, string]>;
  onChange: (value: K) => void;
  size?: '1' | '2' | '3' | '4';
}

export function ChoiceSelect<K extends string>({
  id,
  label,
  value,
  options,
  onChange,
  size = '2',
}: ChoiceSelectProps<K>) {
  const validKeys = new Map<string, K>(options.map(([key]) => [key, key]));

  return (
    <Select.Root
      value={value}
      onValueChange={next => {
        const matched = validKeys.get(next);
        if (matched !== undefined) onChange(matched);
      }}
    >
      <Button asChild size={size} variant="surface" color="gray" radius="large" className="form-select">
        <Select.Trigger id={id} aria-label={label}>
          <Select.Value />
          <Select.Icon aria-hidden="true" className="choice-chevron">
            <span />
          </Select.Icon>
        </Select.Trigger>
      </Button>
      <Select.Portal>
        <Select.Content className="choice-menu" position="popper" sideOffset={4}>
          <Select.Viewport>
            {options.map(([key, text]) => (
              <Select.Item key={key} value={key} className="choice-menu-item">
                <Select.ItemText>{text}</Select.ItemText>
                <Select.ItemIndicator aria-hidden="true">✓</Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
