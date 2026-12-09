import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pluralizeCorrectAnswers } from '../src/lib/correct-answers';

test('pluralizeCorrectAnswers formats Russian plural forms accurately', () => {
  assert.equal(pluralizeCorrectAnswers(1), '1 правильный ответ');
  assert.equal(pluralizeCorrectAnswers(2), '2 правильных ответа');
  assert.equal(pluralizeCorrectAnswers(3), '3 правильных ответа');
  assert.equal(pluralizeCorrectAnswers(4), '4 правильных ответа');
  assert.equal(pluralizeCorrectAnswers(5), '5 правильных ответов');
  assert.equal(pluralizeCorrectAnswers(6), '6 правильных ответов');
  assert.equal(pluralizeCorrectAnswers(11), '11 правильных ответов');
  assert.equal(pluralizeCorrectAnswers(21), '21 правильный ответ');
});
