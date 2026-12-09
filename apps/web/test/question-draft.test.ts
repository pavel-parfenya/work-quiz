import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previewDraft, questionFormData, savedQuestionDraft } from '../src/lib/question-draft';

test('a React draft submits active attachments and previews answers in display order', () => {
  const video = new File(['video'], 'question.mp4', { type: 'video/mp4' });
  const photo = new File(['photo'], 'answer.jpg', { type: 'image/jpeg' });
  const data = questionFormData(
    {
      format: 'video',
      text: ' Что происходит? ',
      media: video,
      videoDurationMs: 2500,
      videoPauseAt: '00:02',
      background: 'graphite',
      backgroundPhoto: photo,
      answerMode: 'choices',
      referenceText: '',
      referencePhoto: null,
      answers: [
        { id: '2', type: 'photo', value: 'Скрытый текст', photo, correct: true },
        { id: '5', type: 'text', value: ' Включили музыку ', photo, correct: true },
      ],
    },
    'Автор вопроса',
  );

  assert.deepEqual(data.getAll('answer'), ['2', '5']);
  assert.deepEqual(data.getAll('correct'), ['2', '5']);
  assert.equal(data.get('video-pause-at'), '00:02');
  assert.equal(data.has('question-background'), false);
  assert.equal(data.has('answer-text-2'), false);
  assert.equal(data.has('answer-photo-5'), false);

  const draft = previewDraft(data, 2500, entry => (entry instanceof File ? entry.name : entry));
  assert.deepEqual(draft, {
    format: 'video',
    text: 'Что происходит?',
    author: 'Автор вопроса',
    media: 'question.mp4',
    videoDurationMs: 2500,
    videoPauseAtMs: 2000,
    background: 'graphite',
    backgroundPhoto: null,
    answers: ['Вариант 1', 'Включили музыку'],
    answerPhotos: ['answer.jpg', null],
    multiple: true,
    correct: [0, 1],
  });
});

test('editing a saved question keeps its attachments, answer order, video pause time and correct answers', async () => {
  const loadFile = async (name: string): Promise<File> => new File([name], name);
  const draft = await savedQuestionDraft(
    {
      id: 'q1',
      submittedAt: '2026-01-01T00:00:00.000Z',
      format: 'video',
      text: 'Что на видео?',
      media: 'question-media.mp4',
      videoDurationMs: 2600,
      videoPauseAtMs: 2000,
      background: 'photo',
      backgroundPhoto: 'question-background.jpg',
      answers: [
        { photo: 'answer-photo-5.jpg', correct: true },
        { text: 'Ответ', correct: false },
      ],
    },
    loadFile,
  );
  const form = questionFormData(draft, 'Автор');
  const questionMedia = form.get('question-media');
  const backgroundMedia = form.get('question-background');
  const answerPhoto = form.get('answer-photo-1');
  assert.equal(draft.videoDurationMs, 2600);
  assert.equal(draft.videoPauseAt, '00:02');
  assert.equal(form.get('video-pause-at'), '00:02');
  assert.ok(questionMedia instanceof File);
  assert.ok(backgroundMedia instanceof File);
  assert.ok(answerPhoto instanceof File);
  assert.equal(questionMedia.name, 'question-media.mp4');
  assert.equal(backgroundMedia.name, 'question-background.jpg');
  assert.equal(answerPhoto.name, 'answer-photo-5.jpg');
  assert.equal(form.get('answer-text-2'), 'Ответ');
  assert.deepEqual(form.getAll('correct'), ['1']);

  const open = await savedQuestionDraft(
    {
      id: 'q2',
      submittedAt: '2026-01-01T00:00:00.000Z',
      format: 'text',
      text: 'Покажи подарок',
      media: null,
      backgroundPhoto: null,
      answers: [],
      openAnswer: { type: 'photo', photo: 'reference-photo.jpg' },
    },
    loadFile,
  );
  const openForm = questionFormData(open, 'Автор');
  const referencePhoto = openForm.get('reference-photo');
  assert.equal(open.videoPauseAt, '');
  assert.equal(openForm.has('video-pause-at'), false);
  assert.equal(openForm.get('background'), 'grid');
  assert.equal(openForm.get('answer-mode'), 'photo');
  assert.ok(referencePhoto instanceof File);
  assert.equal(referencePhoto.name, 'reference-photo.jpg');
  assert.deepEqual(openForm.getAll('answer'), []);
});
