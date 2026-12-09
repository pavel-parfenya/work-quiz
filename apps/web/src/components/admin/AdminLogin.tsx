'use client';

import { Button, Card, Heading, Text, TextField } from '@radix-ui/themes';
import { useState, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';

export interface AdminCredentials {
  readonly username: string;
  readonly password: string;
}

export interface AdminLoginProps {
  onLogin: (credentials: AdminCredentials) => Promise<void>;
}

export function AdminLogin({ onLogin }: AdminLoginProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const username = form.get('username');
    const password = form.get('password');
    setBusy(true);
    setError('');
    try {
      await onLogin({
        username: typeof username === 'string' ? username : '',
        password: typeof password === 'string' ? password : '',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось войти.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card asChild className="panel admin-login">
      <form onSubmit={submit}>
        <Heading as="h1" size="6">
          Вход в кабинет
        </Heading>
        <div className="admin-login-field">
          <Text as="label" htmlFor="admin-username" size="2" weight="medium">
            Логин
          </Text>
          <TextField.Root
            id="admin-username"
            name="username"
            radius="large"
            autoComplete="username"
            autoCapitalize="none"
            maxLength={256}
            required
          />
        </div>
        <div className="admin-login-field">
          <Text as="label" htmlFor="admin-password" size="2" weight="medium">
            Пароль
          </Text>
          <TextField.Root
            id="admin-password"
            name="password"
            radius="large"
            type="password"
            autoComplete="current-password"
            maxLength={256}
            required
          />
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        <Button type="submit" radius="large" disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </Button>
      </form>
    </Card>
  );
}
