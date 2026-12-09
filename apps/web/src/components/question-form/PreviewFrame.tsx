'use client';

import { useLayoutEffect, useRef } from 'react';
import { previewDraft } from '@/lib/question-draft';

export interface PreviewFrameProps {
  data: FormData;
  duration: number;
  onClose: () => void;
}

export function PreviewFrame({ data, duration, onClose }: PreviewFrameProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);

  useLayoutEffect(() => {
    const urls: string[] = [];
    const draft = previewDraft(data, duration, entry => {
      if (typeof entry === 'string') return entry;
      const url = URL.createObjectURL(entry);
      urls.push(url);
      return url;
    });

    function receive(event: MessageEvent): void {
      const frameWindow = frame.current?.contentWindow;
      if (!frameWindow || event.origin !== window.location.origin || event.source !== frameWindow) {
        return;
      }
      if (typeof event.data !== 'object' || event.data === null) return;
      const entries = new Map(Object.entries(event.data));
      const messageType = entries.get('type');
      if (messageType === 'quiz-preview-close') {
        onClose();
        return;
      }
      if (messageType === 'quiz-preview-ready') {
        frameWindow.postMessage({ type: 'quiz-preview-show', draft }, window.location.origin);
      }
    }

    window.addEventListener('message', receive);
    return () => {
      window.removeEventListener('message', receive);
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [data, duration, onClose]);

  return <iframe ref={frame} id="preview-player" src="/?preview" title="Экран игрока" allow="autoplay" />;
}
