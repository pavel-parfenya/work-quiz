import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

export async function readQuestion(dataDirectory, id) {
  const contents = await readFile(join(dataDirectory, id, 'question.json'), 'utf8').catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  return contents === null ? null : JSON.parse(contents);
}

export function questionAttachments(question) {
  return [question.media, question.backgroundPhoto, question.openAnswer?.photo,
    ...question.answers.map(answer => answer.photo)].filter(filename =>
    typeof filename === 'string' && /^[\w-]+\.(?:jpg|png|webp|mp4|webm)$/.test(filename));
}

async function questionDirectories(dataDirectory) {
  const entries = await readdir(dataDirectory, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return entries.filter(entry => entry.isDirectory() && /^[\da-f-]{36}$/.test(entry.name));
}

export async function listQuestions(dataDirectory) {
  const questions = [];
  for (const entry of await questionDirectories(dataDirectory)) {
    const question = await readQuestion(dataDirectory, entry.name);
    if (question) questions.push(question);
  }
  return questions.sort((first, second) =>
    first.submittedAt.localeCompare(second.submittedAt) || first.id.localeCompare(second.id));
}

export async function clearQuestions(dataDirectory) {
  for (const entry of await questionDirectories(dataDirectory)) {
    await rm(join(dataDirectory, entry.name), { recursive: true, force: true });
  }
}
