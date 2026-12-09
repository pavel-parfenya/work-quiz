'use client';

import { Button, Card, Dialog, Heading, RadioCards, Text, TextField } from '@radix-ui/themes';
import { defaultMascot, featuredMascots, mascots, mascotUrl } from '@work-quiz/shared';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { FileButton } from '@/components/common/FileButton';
import { PhotoCropDialog, type PhotoCropSource } from '@/components/common/PhotoCropDialog';
import { PlayerAvatar } from '@/components/common/PlayerAvatar';
import { useObjectUrl } from '@/hooks/use-object-url';
import { maxAvatarSourceBytes } from '@/lib/photo-crop';

const MOBILE_MASCOT_COUNT = 3;

export interface JoinFormProps {
  pending: boolean;
  submit: (path: string, data?: unknown) => Promise<boolean>;
}

export function JoinForm({ pending, submit }: JoinFormProps) {
  const [name, setName] = useState('');
  const [mascot, setMascot] = useState<string>(defaultMascot);
  const [compactChoices, setCompactChoices] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoSource, setPhotoSource] = useState<PhotoCropSource | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [error, setError] = useState('');
  const avatarInput = useRef<HTMLInputElement | null>(null);
  const photoUrl = useObjectUrl(photo);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 680px)');
    const update = () => setCompactChoices(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const baseChoices = compactChoices
    ? featuredMascots.slice(0, MOBILE_MASCOT_COUNT)
    : featuredMascots;
  const choices = baseChoices.includes(mascot)
    ? baseChoices
    : [...baseChoices.slice(0, -1), mascot];

  function pick(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > maxAvatarSourceBytes || !file.size) {
      setPhotoError('Выбери фото до 20 МБ.');
      return;
    }
    setPhotoError('');
    setPhotoSource({ file, input });
  }

  async function join(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending || photoSource) return;
    const data = new FormData();
    data.set('name', name);
    data.set('mascot', mascot);
    if (photo) data.set('photo', photo, 'avatar.jpg');
    setError('');
    try {
      await submit('/join', data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось войти в игру.');
    }
  }

  return (
    <Card asChild className="panel">
      <section id="join-panel">
        <div className="join-heading">
          <span className="join-heading-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 5a4.5 4.5 0 0 0-4.4 3.6L2 15.4a2.8 2.8 0 0 0 4.6 2.7l2.5-2.6h5.8l2.5 2.6a2.8 2.8 0 0 0 4.6-2.7l-1.6-6.8A4.5 4.5 0 0 0 16 5l-2 .8h-4L8 5ZM8.1 8.6v4.2m-2.1-2.1h4.2m6.6-2h.1m2 2h.1m-4.2 0h.1m1.9 2h.1" />
            </svg>
          </span>
          <div>
            <Heading as="h1" size="8">
              Вход в игру
            </Heading>
          </div>
          <img
            className="join-art"
            src="/quiz-join-holiday.webp"
            width="1200"
            height="489"
            alt=""
          />
        </div>
        <form id="join-form" onSubmit={join}>
          <div className="join-name">
            <svg
              className="join-field-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <circle cx="12" cy="7" r="4" />
              <path d="M4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1z" />
            </svg>
            <div>
              <Text as="label" size="2" weight="medium" htmlFor="player-name">
                Никнейм
              </Text>
              <TextField.Root
                id="player-name"
                className="join-input"
                radius="large"
                autoComplete="nickname"
                placeholder="Как тебя показать на экране?"
                minLength={2}
                maxLength={32}
                required
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </div>
          </div>
          <fieldset className="player-photo-field">
            <legend>Аватар</legend>
            <div className="player-photo-row">
              <div className="join-avatar">
                <div className="player-photo-preview">
                  <PlayerAvatar name={name} photo={photoUrl} mascot={mascot} />
                </div>
                <FileButton
                  ref={avatarInput}
                  accept="image/*"
                  className="player-photo-button"
                  aria-label={photo ? 'Заменить фото' : 'Добавить фото'}
                  onChange={pick}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 6h3l2-2.5h6L17 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" />
                    <circle cx="12" cy="13" r="3.5" />
                  </svg>
                </FileButton>
              </div>
              <div className="join-choices">
                <RadioCards.Root
                  className="join-mascots"
                  aria-label="Образы"
                  value={mascot}
                  onValueChange={setMascot}
                >
                  {choices.map(id => (
                    <RadioCards.Item
                      key={id}
                      value={id}
                      aria-label={mascots.get(id)}
                      title={mascots.get(id)}
                    >
                      <img src={mascotUrl(id)} width="96" height="96" alt="" />
                      <span className="join-check" aria-hidden="true">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="m5 12 4.5 4.5L19 7" />
                        </svg>
                      </span>
                    </RadioCards.Item>
                  ))}
                </RadioCards.Root>
                <Dialog.Root>
                  <Dialog.Trigger>
                    <Button
                      type="button"
                      variant="soft"
                      radius="large"
                      className="join-more"
                      aria-label="Выбрать образ"
                      title="Выбрать образ"
                    >
                      <svg viewBox="0 0 24 12" fill="currentColor" aria-hidden="true">
                        <circle cx="4" cy="6" r="2" />
                        <circle cx="12" cy="6" r="2" />
                        <circle cx="20" cy="6" r="2" />
                      </svg>
                    </Button>
                  </Dialog.Trigger>
                  <Dialog.Content className="mascot-dialog" aria-describedby={undefined}>
                    <Dialog.Title size="5" mb="0">
                      Выбери образ
                    </Dialog.Title>
                    <RadioCards.Root
                      className="mascot-picker"
                      aria-label="Образы"
                      value={mascot}
                      onValueChange={setMascot}
                    >
                      {Array.from(mascots, ([id, label]) => (
                        <RadioCards.Item key={id} value={id} aria-label={label} title={label}>
                          <img src={mascotUrl(id)} width="64" height="64" alt="" />
                        </RadioCards.Item>
                      ))}
                    </RadioCards.Root>
                    <Dialog.Close>
                      <Button type="button" radius="large">
                        Готово
                      </Button>
                    </Dialog.Close>
                  </Dialog.Content>
                </Dialog.Root>
              </div>
            </div>
            {photo && (
              <Button
                type="button"
                className="remove-player-photo"
                variant="ghost"
                color="gray"
                radius="large"
                onClick={() => {
                  setPhoto(null);
                  setPhotoError('');
                  avatarInput.current?.focus();
                }}
              >
                Убрать фото
              </Button>
            )}
            <ErrorMessage>{photoError}</ErrorMessage>
          </fieldset>
          <ErrorMessage id="join-error">{error}</ErrorMessage>
          <Button
            type="submit"
            className="game-submit"
            radius="large"
            disabled={pending || Boolean(photoSource)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 4.5a1 1 0 0 1 1.5-.9l13 7.5a1 1 0 0 1 0 1.8l-13 7.5a1 1 0 0 1-1.5-.9z" />
            </svg>
            Войти в лобби
          </Button>
        </form>
        {photoSource && (
          <PhotoCropDialog
            source={photoSource}
            avatar
            onCancel={() => setPhotoSource(null)}
            onSave={cropped => {
              setPhoto(cropped);
              setPhotoSource(null);
            }}
          />
        )}
      </section>
    </Card>
  );
}
