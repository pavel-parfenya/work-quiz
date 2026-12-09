import { Avatar, Button, Callout } from '@radix-ui/themes';
import { getNonce } from 'get-nonce';
import { Select } from 'radix-ui';
import { useEffect, useState } from 'react';
import { mascots, mascotUrl } from '../public/mascots.js';
import { FoundevsLogo } from './foundevs-logo.jsx';

export function Header({ form = false, children }) {
  return (
    <header className={form ? 'site-header form-header' : 'site-header'}>
      <div className="header-inner">
        <div className="identity">
          <FoundevsLogo />
          {form && <span>Новогодний квиз</span>}
        </div>
        {form ? (
          <div className="form-header-actions">
            {children}
            <span className="quiz-year"><span aria-hidden="true">❄︎</span> 2026</span>
          </div>
        ) : children}
      </div>
    </header>
  );
}

export function ChoiceSelect({ id, label, value, options, onChange, size = '2' }) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Button asChild size={size} variant="surface" color="gray" radius="large" className="form-select">
        <Select.Trigger id={id} aria-label={label}>
          <Select.Value />
          <Select.Icon aria-hidden="true" className="choice-chevron"><span /></Select.Icon>
        </Select.Trigger>
      </Button>
      <Select.Portal>
        <Select.Content className="choice-menu" position="popper" sideOffset={4}>
          <Select.Viewport nonce={getNonce()}>
            {Object.entries(options).map(([key, text]) => (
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

export function ErrorMessage({ children, id, className = '' }) {
  if (!children) return null;
  return (
    <Callout.Root role="alert" id={id} className={`form-error ${className}`} color="red" size="1">
      <Callout.Text>{children}</Callout.Text>
    </Callout.Root>
  );
}

export function PlayerAvatar({ name, photo, mascot }) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?';
  if (mascots.has(mascot)) {
    return (
      <span className="player-avatar mascot-avatar" aria-hidden="true">
        <Avatar className="mascot-face" radius="full" fallback={name ? initial : ''} src={photo || undefined} />
        <img className="mascot-frame" src={mascotUrl(mascot)} alt="" />
      </span>
    );
  }
  return <Avatar className="player-avatar" radius="full" aria-hidden="true" fallback={initial} src={photo || undefined} />;
}

export function FileButton({ children, className, variant = 'soft', ...inputProps }) {
  return (
    <Button asChild variant={variant} radius="large" className={className}>
      <label>
        <input type="file" {...inputProps} />
        {children}
      </label>
    </Button>
  );
}

export function useObjectUrl(file) {
  const [object, setObject] = useState(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setObject({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return object?.file === file ? object?.url : undefined;
}
