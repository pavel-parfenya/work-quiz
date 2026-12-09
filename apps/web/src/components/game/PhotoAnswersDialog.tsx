'use client';

import { Button, Dialog } from '@radix-ui/themes';
import { PhotoAnswersForm } from './PhotoAnswersForm';

export function PhotoAnswersDialog() {
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <Button type="button" className="organizer-trigger" variant="soft" radius="large">
          Фотоответы
        </Button>
      </Dialog.Trigger>
      <Dialog.Content className="organizer-dialog" aria-describedby={undefined}>
        <div className="organizer-heading">
          <Dialog.Title as="h2" size="5" mb="0">
            Фотоответы
          </Dialog.Title>
          <Dialog.Close>
            <Button type="button" variant="surface" color="gray" radius="large">
              Закрыть
            </Button>
          </Dialog.Close>
        </div>
        <PhotoAnswersForm />
      </Dialog.Content>
    </Dialog.Root>
  );
}
