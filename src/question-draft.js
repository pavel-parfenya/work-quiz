export const newAnswer = id => ({ id: String(id), type: 'text', value: '', photo: null, correct: false });

export async function savedQuestionDraft(question, loadFile) {
  const { format, text, media, background = 'grid', backgroundPhoto, videoDurationMs = 0, openAnswer } = question;
  const load = filename => filename ? loadFile(filename) : null;
  const [mediaFile, backgroundFile, referencePhoto, answers] = await Promise.all([
    load(media), load(backgroundPhoto), load(openAnswer?.photo),
    Promise.all(question.answers.map(async (answer, index) => ({
      id: String(index + 1), type: answer.photo ? 'photo' : 'text', value: answer.text ?? '',
      photo: await load(answer.photo), correct: answer.correct,
    }))),
  ]);
  return {
    format, text, media: mediaFile, background, backgroundPhoto: backgroundFile, videoDurationMs,
    answers: answers.length ? answers : [newAnswer(1), newAnswer(2)],
    answerMode: openAnswer?.type ?? 'choices', referenceText: openAnswer?.text ?? '', referencePhoto,
  };
}

export function questionFormData({ format, text, media, background, backgroundPhoto, answers, answerMode, referenceText, referencePhoto }, author) {
  const data = new FormData();
  data.set('author', author);
  data.set('format', format);
  data.set('question', text);
  data.set('background', background);
  if (format !== 'text' && media) data.set('question-media', media);
  if (background === 'photo' && backgroundPhoto) data.set('question-background', backgroundPhoto);
  if (answerMode === 'text' || answerMode === 'photo') {
    data.set('answer-mode', answerMode);
    if (answerMode === 'text') data.set('reference-text', referenceText);
    if (answerMode === 'photo' && referencePhoto) data.set('reference-photo', referencePhoto);
    return data;
  }
  for (const { id, type, value, photo, correct } of answers) {
    data.append('answer', id);
    data.set(`answer-type-${id}`, type);
    if (type === 'text') data.set(`answer-text-${id}`, value);
    else if (photo) data.set(`answer-photo-${id}`, photo);
    if (correct) data.append('correct', id);
  }
  return data;
}

export function previewDraft(data, videoDurationMs, mediaUrl) {
  function source(name) {
    return data.has(name) ? mediaUrl(data.get(name)) : null;
  }
  const ids = data.getAll('answer');
  const correct = new Set(data.getAll('correct'));
  const answerMode = data.get('answer-mode');
  return {
    format: data.get('format'),
    text: data.get('question').trim(),
    author: data.get('author'),
    media: source('question-media'),
    videoDurationMs,
    background: data.get('background'),
    backgroundPhoto: source('question-background'),
    answers: ids.map((id, index) => data.get(`answer-text-${id}`)?.trim() || `Вариант ${index + 1}`),
    answerPhotos: ids.map(id => source(`answer-photo-${id}`)),
    multiple: correct.size > 1,
    correct: ids.flatMap((id, index) => correct.has(id) ? [index] : []),
    ...(answerMode === 'text' && { answerMode, referenceText: data.get('reference-text').trim() }),
    ...(answerMode === 'photo' && { answerMode, referencePhoto: source('reference-photo') }),
  };
}
