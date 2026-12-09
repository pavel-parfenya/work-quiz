'use client';

import { ChoiceSelect, type ChoiceSelectProps } from '@/components/common/ChoiceSelect';

export interface EditorSelectProps<K extends string = string> extends ChoiceSelectProps<K> {
  mobile: boolean;
}

export function EditorSelect<K extends string>({
  mobile,
  id,
  label,
  options,
  value,
  onChange,
  size,
}: EditorSelectProps<K>) {
  if (!mobile) {
    return (
      <ChoiceSelect
        id={id}
        label={label}
        options={options}
        value={value}
        onChange={onChange}
        size={size}
      />
    );
  }

  const validKeys = new Map<string, K>(options.map(([key]) => [key, key]));

  return (
    <select
      className="editor-select"
      id={id}
      aria-label={label}
      value={value}
      onChange={event => {
        const matched = validKeys.get(event.target.value);
        if (matched !== undefined) onChange(matched);
      }}
    >
      {options.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );
}
