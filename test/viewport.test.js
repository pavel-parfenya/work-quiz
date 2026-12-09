import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packPages, watchViewport } from '../public/viewport.js';

test('pagination retains order and every item, including an oversized item', () => {
  let visible;
  assert.deepEqual(packPages([2, 1, 4, 1, 2], page => { visible = page; },
    () => visible.reduce((height, item) => height + item, 0) <= 3), [[2, 1], [4], [1, 2]]);
});

test('the mobile keyboard reduces visible space without enabling the compact layout', () => {
  const viewport = Object.assign(new EventTarget(), { height: 720, scale: 1, offsetTop: 0 });
  const classes = new Map();
  const styles = new Map();
  const mobileForm = { matches: false };
  let pendingFrame;
  let scrolls = 0;
  const view = Object.assign(new EventTarget(), {
    innerHeight: 720,
    visualViewport: viewport,
    matchMedia: () => mobileForm,
    document: {
      body: { classList: { contains: name => name === 'question-form-page' } },
      documentElement: {
        classList: { toggle: (name, value) => classes.set(name, value) },
        style: { setProperty: (name, value) => styles.set(name, value) },
      },
      activeElement: { matches: () => true, scrollIntoView: () => scrolls++ },
    },
    requestAnimationFrame: callback => { pendingFrame = callback; },
    cancelAnimationFrame: () => {},
  });
  view.parent = view;
  watchViewport(view);

  Object.assign(viewport, { height: 390, offsetTop: 35 });
  viewport.dispatchEvent(new Event('resize'));
  pendingFrame();
  assert.equal(styles.get('--viewport-height'), '390px');
  assert.equal(styles.get('--viewport-offset'), '35px');
  assert.equal(classes.get('keyboard-open'), true);
  assert.equal(classes.get('compact-height'), false);
  assert.equal(classes.get('short-height'), false);
  assert.equal(scrolls, 1);

  mobileForm.matches = true;
  viewport.height = 310;
  viewport.dispatchEvent(new Event('resize'));
  pendingFrame();
  assert.equal(styles.get('--viewport-height'), '310px');
  assert.equal(scrolls, 1, 'leave scrolling to the browser on the mobile author page');

  Object.assign(viewport, { height: 380, offsetTop: 50, scale: 2 });
  viewport.dispatchEvent(new Event('scroll'));
  pendingFrame();
  assert.equal(styles.get('--viewport-height'), '720px');
  assert.equal(styles.get('--viewport-offset'), '0px');
  assert.equal(classes.get('keyboard-open'), false);

  view.innerHeight = 390;
  Object.assign(viewport, { height: 390, offsetTop: 0, scale: 1 });
  view.dispatchEvent(new Event('resize'));
  pendingFrame();
  assert.equal(classes.get('short-height'), true);
  assert.equal(classes.get('keyboard-open'), false);
});
