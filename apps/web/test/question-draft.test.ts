import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createInitialDraft,
  previewDraft,
  questionFormData,
  savedQuestionDraft,
} from '../src/lib/question-draft';

test('a React draft submits active attachments and previews answers in display order', () => {
  const video = new File(['video'], 'question.mp4', { type: 'video/mp4' });
  const photo = new File(['photo'], 'answer.jpg', { type: 'image/jpeg' });
  const data = questionFormData(
    {
      format: 'video',
      category: '  Кино  и   мемы ',
      text: ' Что происходит? ',
      media: video,
      separateAnswerMedia: false,
      answerMedia: null,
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

  assert.equal(data.get('category'), 'Кино и мемы');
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

test('initial draft uses foundevs category by default', () => {
  assert.equal(createInitialDraft().category, 'foundevs');
});

test('editing a saved question keeps its attachments, category, answer order, video pause time and correct answers', async () => {
  const loadFile = async (name: string): Promise<File> => new File([name], name);
  const draft = await savedQuestionDraft(
    {
      id: 'q1',
      submittedAt: '2026-01-01T00:00:00.000Z',
      format: 'video',
      category: 'Корпоратив',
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
  assert.equal(draft.category, 'Корпоратив');
  assert.equal(form.get('category'), 'Корпоратив');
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
  assert.equal(open.category, 'foundevs');
  assert.equal(openForm.get('category'), 'foundevs');
  assert.equal(open.videoPauseAt, '');
  assert.equal(openForm.has('video-pause-at'), false);
  assert.equal(openForm.get('background'), 'grid');
  assert.equal(openForm.get('answer-mode'), 'photo');
  assert.ok(referencePhoto instanceof File);
  assert.equal(referencePhoto.name, 'reference-photo.jpg');
  assert.deepEqual(openForm.getAll('answer'), []);
});

test('photo question draft serializes, previews and reloads separate answer photo only when enabled', async () => {
  const questionPhoto = new File(['question'], 'question.jpg', { type: 'image/jpeg' });
  const answerPhoto = new File(['answer'], 'answer.jpg', { type: 'image/jpeg' });

  const withSeparate = questionFormData(
    {
      format: 'photo',
      category: 'foundevs',
      text: 'Угадай кадр',
      media: questionPhoto,
      separateAnswerMedia: true,
      answerMedia: answerPhoto,
      videoDurationMs: 0,
      videoPauseAt: '',
      background: 'grid',
      backgroundPhoto: null,
      answerMode: 'choices',
      referenceText: '',
      referencePhoto: null,
      answers: [
        { id: '1', type: 'text', value: 'Один', photo: null, correct: true },
        { id: '2', type: 'text', value: 'Два', photo: null, correct: false },
      ],
    },
    'Автор',
  );
  assert.equal(withSeparate.get('separate-answer-media'), 'true');
  assert.equal(withSeparate.get('question-answer-media'), answerPhoto);

  const previewWithAnswer = previewDraft(withSeparate, 0, entry => (entry instanceof File ? entry.name : entry));
  assert.equal(previewWithAnswer.media, 'question.jpg');
  assert.equal(previewWithAnswer.answerMedia, 'answer.jpg');

  const withoutSeparate = questionFormData(
    {
      format: 'photo',
      category: 'foundevs',
      text: 'Угадай кадр',
      media: questionPhoto,
      separateAnswerMedia: false,
      answerMedia: answerPhoto,
      videoDurationMs: 0,
      videoPauseAt: '',
      background: 'grid',
      backgroundPhoto: null,
      answerMode: 'choices',
      referenceText: '',
      referencePhoto: null,
      answers: [
        { id: '1', type: 'text', value: 'Один', photo: null, correct: true },
        { id: '2', type: 'text', value: 'Два', photo: null, correct: false },
      ],
    },
    'Автор',
  );
  assert.equal(withoutSeparate.has('separate-answer-media'), false);
  assert.equal(withoutSeparate.has('question-answer-media'), false);

  const previewSingle = previewDraft(withoutSeparate, 0, entry => (entry instanceof File ? entry.name : entry));
  assert.equal(previewSingle.media, 'question.jpg');
  assert.equal('answerMedia' in previewSingle, false);

  const loadFile = async (name: string): Promise<File> => new File([name], name);
  const reloaded = await savedQuestionDraft(
    {
      id: 'q-photo',
      submittedAt: '2026-01-01T00:00:00.000Z',
      format: 'photo',
      text: 'Кто это?',
      media: 'question-media.jpg',
      answerMedia: 'question-answer-media.jpg',
      background: 'grid',
      backgroundPhoto: null,
      answers: [
        { text: 'А', correct: true },
        { text: 'Б', correct: false },
      ],
    },
    loadFile,
  );
  assert.equal(reloaded.separateAnswerMedia, true);
  assert.equal(reloaded.answerMedia?.name, 'question-answer-media.jpg');
});

