'use client';

import { formats } from '@work-quiz/shared';
import { useState, type ChangeEvent } from 'react';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { FileButton } from '@/components/common/FileButton';
import { PhotoCropDialog, type PhotoCropSource } from '@/components/common/PhotoCropDialog';
import { useObjectUrl } from '@/hooks/use-object-url';

export interface UploadFieldProps {
  id: string;
  label: string;
  title?: string;
  format: 'photo' | 'video';
  file: File | null;
  onChange: (file: File | null) => void;
  onDuration?: (durationMs: number) => void;
  validation?: string;
}

export function UploadField({
  id,
  label,
  title = 'Прикрепить картинку',
  format,
  file,
  onChange,
  onDuration,
  validation = '',
}: UploadFieldProps) {
  const constraints = formats[format];
  const url = useObjectUrl(file);
  const [error, setError] = useState('');
  const [source, setSource] = useState<PhotoCropSource | null>(null);
  const message = error || validation;

  function choose(event: ChangeEvent<HTMLInputElement>): void {
    const input = event.currentTarget;
    const selected = input.files?.[0];
    input.value = '';
    if (!selected) return;
    const maxSourceBytes = constraints.sourceMaxBytes ?? constraints.maxBytes;
    if (selected.size > maxSourceBytes || !selected.size) {
      if (format === 'video') onChange(null);
      setError(`Проверь размер файла «${selected.name}». ${constraints.description}.`);
      return;
    }
    setError('');
    if (format === 'photo') {
      setSource({ file: selected, input });
      return;
    }
    onChange(selected);
  }

  function unavailable(): void {
    const fileName = file?.name ?? 'файл';
    onChange(null);
    setError(`Не удалось открыть «${fileName}». ${constraints.description}.`);
  }

  return (
    <div className="upload">
      <FileButton
        id={id}
        className="upload-control"
        aria-label={label}
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? `${id}-hint ${id}-error` : `${id}-hint`}
        accept={constraints.accept}
        onChange={choose}
      >
        <span className="upload-icon" aria-hidden="true">
          +
        </span>
        <span>
          <span className="upload-title">{file?.name ?? title}</span>
          <span className="upload-hint" id={`${id}-hint`}>
            {constraints.description}
          </span>
        </span>
      </FileButton>
      <ErrorMessage id={`${id}-error`} className="upload-error">
        {message}
      </ErrorMessage>
      {url && (
        <div className="media-preview">
          {format === 'video' ? (
            <video
              src={url}
              controls
              playsInline
              preload="metadata"
              onError={unavailable}
              onLoadedMetadata={event => {
                const { duration } = event.currentTarget;
                onDuration?.(Number.isFinite(duration) ? Math.ceil(duration * 1000) : 0);
              }}
            />
          ) : (
            <img alt="Предпросмотр вложения" src={url} onError={unavailable} />
          )}
        </div>
      )}
      {source && (
        <PhotoCropDialog
          source={source}
          onCancel={() => setSource(null)}
          onSave={photo => {
            onChange(photo);
            setSource(null);
          }}
        />
      )}
    </div>
  );
}
