import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packPages, watchViewport, type ViewportVisualLike, type ViewportWindowLike } from '../src/viewport';

test('pagination retains order and every item, including an oversized item', () => {
  let visible: number[] = [];
  assert.deepEqual(
    packPages(
      [2, 1, 4, 1, 2],
      page => {
        visible = page;
      },
      () => visible.reduce((height, item) => height + item, 0) <= 3,
    ),
    [[2, 1], [4], [1, 2]],
  );
});

test('the mobile keyboard reduces visible space without enabling the compact layout', () => {
  const viewportTarget = new EventTarget();
  const viewport: ViewportVisualLike & {
    height: number;
    scale: number;
    offsetTop: number;
    dispatchEvent: (event: Event) => boolean;
  } = {
    height: 720,
    scale: 1,
    offsetTop: 0,
    addEventListener: (type, listener) => viewportTarget.addEventListener(type, listener),
    removeEventListener: (type, listener) => viewportTarget.removeEventListener(type, listener),
    dispatchEvent: event => viewportTarget.dispatchEvent(event),
  };

  const classes = new Map<string, boolean | undefined>();
  const styles = new Map<string, string>();
  const mobileForm = { matches: false };
  let pendingFrame: FrameRequestCallback | undefined;
  let scrolls = 0;

  const viewTarget = new EventTarget();
  const view: ViewportWindowLike & {
    innerHeight: number;
    parent: { innerHeight: number };
  } = {
    innerHeight: 720,
    parent: { innerHeight: 720 },
    visualViewport: viewport,
    matchMedia: () => mobileForm,
    document: {
      body: { classList: { contains: name => name === 'question-form-page' } },
      documentElement: {
        classList: {
          toggle: (name, value) => {
            classes.set(name, value);
            return Boolean(value);
          },
        },
        style: {
          setProperty: (name, value) => {
            styles.set(name, value);
          },
        },
      },
      activeElement: {
        matches: () => true,
        scrollIntoView: () => {
          scrolls += 1;
        },
      },
    },
    requestAnimationFrame: callback => {
      pendingFrame = callback;
      return 1;
    },
    cancelAnimationFrame: () => {},
    addEventListener: (type, listener) => viewTarget.addEventListener(type, listener),
    removeEventListener: (type, listener) => viewTarget.removeEventListener(type, listener),
    dispatchEvent: event => viewTarget.dispatchEvent(event),
  };
  view.parent = view;
  const dispose = watchViewport(view);

  Object.assign(viewport, { height: 390, offsetTop: 35 });
  viewport.dispatchEvent(new Event('resize'));
  pendingFrame?.(0);
  assert.equal(styles.get('--viewport-height'), '390px');
  assert.equal(styles.get('--viewport-offset'), '35px');
  assert.equal(classes.get('keyboard-open'), true);
  assert.equal(classes.get('compact-height'), false);
  assert.equal(classes.get('short-height'), false);
  assert.equal(scrolls, 1);

  mobileForm.matches = true;
  viewport.height = 310;
  viewport.dispatchEvent(new Event('resize'));
  pendingFrame?.(0);
  assert.equal(styles.get('--viewport-height'), '310px');
  assert.equal(scrolls, 1, 'leave scrolling to the browser on the mobile author page');

  Object.assign(viewport, { height: 380, offsetTop: 50, scale: 2 });
  viewport.dispatchEvent(new Event('scroll'));
  pendingFrame?.(0);
  assert.equal(styles.get('--viewport-height'), '720px');
  assert.equal(styles.get('--viewport-offset'), '0px');
  assert.equal(classes.get('keyboard-open'), false);

  view.innerHeight = 390;
  Object.assign(viewport, { height: 390, offsetTop: 0, scale: 1 });
  view.dispatchEvent(new Event('resize'));
  pendingFrame?.(0);
  assert.equal(classes.get('short-height'), true);
  assert.equal(classes.get('keyboard-open'), false);

  dispose();
});
