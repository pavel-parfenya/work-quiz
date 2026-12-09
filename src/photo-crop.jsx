import { Button, Dialog, Text } from '@radix-ui/themes';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampPosition, cropBounds, drawCrop, saveCrop } from './photo-crop.js';
import { ErrorMessage, useObjectUrl } from './ui.jsx';

const ratios = { square: 1, wide: 16 / 9, tall: 9 / 16 };

export function PhotoCrop({ source, avatar = false, onCancel, onSave }) {
  const { file, input } = source;
  const url = useObjectUrl(file);
  const [image, setImage] = useState(null);
  const [shape, setShape] = useState(avatar ? 'square' : 'original');
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0.5, y: 0.5 });
  const [error, setError] = useState('');
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef(null);
  const drag = useRef(null);

  useEffect(() => {
    if (!url) return;
    let active = true;
    const photo = new Image();
    photo.src = url;
    photo.decode().then(() => {
      if (!photo.naturalWidth || !photo.naturalHeight) throw new Error();
      if (active) setImage(photo);
    }).catch(() => {
      if (active) setError('Не удалось открыть фото. Попробуй другую картинку.');
    });
    return () => { active = false; };
  }, [url]);

  const ratio = image && (ratios[shape] ?? image.naturalWidth / image.naturalHeight);
  const crop = image && cropBounds(image.naturalWidth, image.naturalHeight, ratio, zoom, position);

  useLayoutEffect(() => {
    if (canvas.current && crop) drawCrop(canvas.current, image, crop);
  });

  function pan(x, y) {
    setPosition(previous => ({
      x: clampPosition(previous.x + x * crop.width / Math.max(1, image.naturalWidth - crop.width)),
      y: clampPosition(previous.y + y * crop.height / Math.max(1, image.naturalHeight - crop.height)),
    }));
  }

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY };
  }

  function moveDrag(event) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { width, height } = event.currentTarget.getBoundingClientRect();
    pan((drag.current.x - event.clientX) / width, (drag.current.y - event.clientY) / height);
    drag.current = { x: event.clientX, y: event.clientY };
  }

  function moveWithArrows(event) {
    const offset = { ArrowLeft: [0.06, 0], ArrowRight: [-0.06, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[event.key];
    if (!offset) return;
    event.preventDefault();
    pan(...offset);
  }

  async function apply() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      onSave(await saveCrop(file, image, crop, avatar));
    } catch {
      setError('Не удалось сохранить кадр. Попробуй другую картинку.');
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open && !saving.current) onCancel(); }}>
      <Dialog.Content className="photo-crop-dialog" onPointerDownOutside={event => event.preventDefault()}
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (input.isConnected && !input.closest('[hidden]')) input.focus({ preventScroll: true });
        }}>
        <div>
          <Dialog.Title size="5">Кадрировать фото</Dialog.Title>
          <Dialog.Description size="2" color="gray">Приблизь фото и сдвинь его пальцем, мышью или стрелками.</Dialog.Description>
        </div>
        <div className="photo-crop-stage">
          {error ? <ErrorMessage>{error}</ErrorMessage> : crop ? (
            <canvas ref={canvas} className={avatar ? 'avatar-crop' : undefined} width={Math.max(1, Math.round(640 * Math.min(1, ratio)))}
              height={Math.max(1, Math.round(640 * Math.min(1, 1 / ratio)))}
              tabIndex={0} aria-label="Кадр фото" onPointerDown={startDrag} onPointerMove={moveDrag}
              onLostPointerCapture={() => { drag.current = null; }} onKeyDown={moveWithArrows} />
          ) : <Text size="2" role="status">Открываем фото…</Text>}
        </div>
        <div className="photo-crop-controls">
          <Text as="label" size="2" weight="medium">
            Масштаб
            <input type="range" min="1" max="5" step="0.05" value={zoom}
              aria-valuetext={`${Math.round(zoom * 100)} %`} disabled={!crop || Boolean(error) || busy}
              onChange={event => setZoom(event.currentTarget.valueAsNumber)} />
          </Text>
          {!avatar && (
            <Text as="label" size="2" weight="medium">
              Пропорции
              <select value={shape} disabled={!crop || Boolean(error) || busy} onChange={event => setShape(event.currentTarget.value)}>
                <option value="original">Исходные</option>
                <option value="square">Квадрат 1:1</option>
                <option value="wide">Горизонт 16:9</option>
                <option value="tall">Вертикаль 9:16</option>
              </select>
            </Text>
          )}
        </div>
        <div className="photo-crop-actions">
          <Dialog.Close>
            <Button type="button" radius="large" variant="surface" color="gray" disabled={busy}>Отмена</Button>
          </Dialog.Close>
          <Button type="button" radius="large" disabled={!crop || Boolean(error) || busy} onClick={apply}>
            {busy ? 'Сохраняем…' : 'Сохранить кадр'}
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
