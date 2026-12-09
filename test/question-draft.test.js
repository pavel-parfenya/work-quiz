import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewDraft, questionFormData, savedQuestionDraft } from '../src/question-draft.js';

test('a React draft submits active attachments and previews answers in display order', () => {
  const video = new File(['video'], 'question.mp4', { type: 'video/mp4' });
  const photo = new File(['photo'], 'answer.jpg', { type: 'image/jpeg' });
  const data = questionFormData({
    format: 'video',
    text: ' Что происходит? ',
    media: video,
    background: 'graphite',
    backgroundPhoto: photo,
    answers: [
      { id: '2', type: 'photo', value: 'Скрытый текст', photo, correct: true },
      { id: '5', type: 'text', value: ' Включили музыку ', photo, correct: true },
    ],
  }, 'Автор вопроса');

  assert.deepEqual(data.getAll('answer'), ['2', '5']);
  assert.deepEqual(data.getAll('correct'), ['2', '5']);
  assert.equal(data.has('question-background'), false);
  assert.equal(data.has('answer-text-2'), false);
  assert.equal(data.has('answer-photo-5'), false);

  const draft = previewDraft(data, 2500, file => file.name);
  assert.deepEqual(draft, {
    format: 'video',
    text: 'Что происходит?',
    author: 'Автор вопроса',
    media: 'question.mp4',
    videoDurationMs: 2500,
    background: 'graphite',
    backgroundPhoto: null,
    answers: ['Вариант 1', 'Включили музыку'],
    answerPhotos: ['answer.jpg', null],
    multiple: true,
    correct: [0, 1],
  });
});

test('editing a saved question keeps its attachments, answer order and correct answers', async () => {
  const loadFile = async name => new File([name], name);
  const draft = await savedQuestionDraft({
    format: 'video', text: 'Что на видео?', media: 'question-media.mp4', videoDurationMs: 2600,
    background: 'photo', backgroundPhoto: 'question-background.jpg',
    answers: [{ photo: 'answer-photo-5.jpg', correct: true }, { text: 'Ответ', correct: false }],
  }, loadFile);
  const form = questionFormData(draft, 'Автор');
  assert.equal(draft.videoDurationMs, 2600);
  assert.equal(form.get('question-media').name, 'question-media.mp4');
  assert.equal(form.get('question-background').name, 'question-background.jpg');
  assert.equal(form.get('answer-photo-1').name, 'answer-photo-5.jpg');
  assert.equal(form.get('answer-text-2'), 'Ответ');
  assert.deepEqual(form.getAll('correct'), ['1']);

  const open = await savedQuestionDraft({
    format: 'text', text: 'Покажи подарок', answers: [], openAnswer: { type: 'photo', photo: 'reference-photo.jpg' },
  }, loadFile);
  const openForm = questionFormData(open, 'Автор');
  assert.equal(openForm.get('background'), 'grid');
  assert.equal(openForm.get('answer-mode'), 'photo');
  assert.equal(openForm.get('reference-photo').name, 'reference-photo.jpg');
  assert.deepEqual(openForm.getAll('answer'), []);
});
