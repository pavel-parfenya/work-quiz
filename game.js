import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpError } from './http-error.js';
import { inspectVideo } from './media.js';
import { clearQuestions, listQuestions, readQuestion } from './questions.js';
import { centsPerPoint, finalBetTimeMs, finalRouletteTimeMs, leaderboardInterval, leaderboardTimeMs, maxOpenAnswerLength, photoVoteTimeMs, playerVoteTimeMs, questionPrepareTimeMs, questionTimeMs, revealTimeMs, rouletteColor, rouletteColors, roulettePocketCount, rouletteTimeMs } from './public/formats.js';
import { mascots } from './public/mascots.js';
const maxPlayers = 50;
const unitsPerPoint = 60; // All possible answer counts from 1 to 6 divide 60.
const balanceInCents = score => Math.round(score * centsPerPoint / unitsPerPoint);
const canBet = player => balanceInCents(player.score) > 0;

const raceEvents = {
  bitcoin: { title: 'Биткоин упал', description: 'У всех игроков −10% от баланса', discountPercent: 10 },
  layoff: { title: 'Сокращение', description: 'Случайный игрок теряет до $100', cents: -10_000, target: 'random' },
  bonus: { title: 'Новогодняя премия', description: '+$50 каждому игроку', cents: 5_000 },
  santa: { title: 'Тайный Санта', description: '+$150 случайному игроку', cents: 15_000, target: 'random' },
  comeback: { title: 'Второе дыхание', description: '+$100 игрокам на последнем месте', cents: 10_000, target: 'last' },
  gifts: { title: 'Подарки подорожали', description: 'Каждый игрок теряет до $25', cents: -2_500 },
  fanFavorite: { title: 'Приз зрительских симпатий', description: 'Победитель получает +$50', cents: 5_000 },
};

const digest = value => createHash('sha256').update(value).digest();
const mediaUrl = (id, filename) => filename ? `/api/game/media/${id}/${filename}` : null;
const roundPhotos = game => Object.values(game.photoAnswers?.[game.questions[game.questionIndex]?.id] ?? {});

function currentPhotoVote(game, sessionId, questionId) {
  return game.photoVotes && game.sessionId === sessionId && game.questions[game.questionIndex]?.id === questionId;
}

function requireRunningGame(game) {
  if (game.pausedAt != null) throw new HttpError('Игра на паузе. Дождись продолжения.', 409);
}

function resumeGame(game, time) {
  const duration = Math.max(0, time - game.pausedAt);
  game.deadline += duration;
  if (game.openedAt != null) game.openedAt += duration;
  delete game.pausedAt;
}

function newLobby() {
  return { sessionId: randomUUID(), phase: 'lobby', players: [], questions: [], questionIndex: -1, deadline: null, answers: {} };
}

const normalizeAnswer = text => text.normalize().trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ru');

function score(question, response) {
  if (question.openAnswer?.type === 'text') {
    return typeof response === 'string' && normalizeAnswer(response) === normalizeAnswer(question.openAnswer.text) ? unitsPerPoint : 0;
  }
  if (question.openAnswer?.type === 'photo') return 0;
  const selected = response ?? [];
  const correctCount = question.answers.filter(answer => answer.correct).length;
  const incorrectCount = question.answers.length - correctCount;
  const hits = selected.filter(index => question.answers[index].correct).length;
  const penalty = incorrectCount ? (selected.length - hits) * (unitsPerPoint / incorrectCount) : 0;
  return Math.max(0, hits * (unitsPerPoint / correctCount) - penalty);
}

function reveal(game, time) {
  const question = game.questions[game.questionIndex];
  for (const player of game.players) {
    player.score += score(question, game.answers[player.id]);
  }
  game.phase = 'reveal';
  game.deadline = time + revealTimeMs;
}

function closeAnswers(game, time) {
  if (roundPhotos(game).length) {
    game.phase = 'photo-vote';
    game.photoVotes = {};
    game.deadline = time + photoVoteTimeMs;
  } else {
    reveal(game, time);
  }
}

function questionImages(question) {
  return [
    question.format === 'photo' ? question.media : null,
    ...question.answers.map(answer => answer.photo),
    question.backgroundPhoto,
  ].filter(Boolean);
}

function openQuestion(game, time) {
  game.phase = 'question';
  game.openedAt = time;
  game.deadline = time + questionTimeMs + (game.questions[game.questionIndex].videoDurationMs ?? 0);
}

function openRound(game, time) {
  if (!questionImages(game.questions[game.questionIndex]).length) return openQuestion(game, time);
  game.phase = 'prepare';
  game.deadline = time + questionPrepareTimeMs;
  delete game.openedAt;
}

function showEventResult(game, time) {
  game.phase = 'event';
  game.deadline = time + leaderboardTimeMs;
}

function finishRoulette(game, time) {
  const { candidates, winner, cents } = game.event.roulette;
  const player = game.players[candidates[winner]];
  player.score = Math.max(0, player.score + cents * unitsPerPoint / centsPerPoint);
  game.event.playerName = player.name;
  delete game.event.roulette;
  showEventResult(game, time);
}

function openRoulette(game, time, candidates, winner, cents) {
  game.event.roulette = { candidates, winner, cents };
  if (candidates.length === 1) {
    finishRoulette(game, time);
    return;
  }
  game.phase = 'roulette';
  game.deadline = time + rouletteTimeMs;
}

function openEvent(game, roundNumber, randomIndex) {
  const remaining = game.remainingEvents?.length ? game.remainingEvents
    : Object.keys(raceEvents).filter(id => id !== 'fanFavorite' || game.players.length > 1);
  const [eventId] = remaining.splice(randomIndex(remaining.length), 1);
  const { title, description, discountPercent, cents, target } = raceEvents[eventId];
  const previousBalances = game.players.map(player => balanceInCents(player.score));
  const randomPlayerIndex = target === 'random' ? randomIndex(game.players.length) : null;
  game.event = { title, description, playerName: null, previousBalances };
  game.remainingEvents = remaining;
  game.nextEventRound = roundNumber + 2 + randomIndex(2);
  if (eventId === 'fanFavorite') {
    game.event.votes = {};
    game.phase = 'player-vote';
    game.deadline += playerVoteTimeMs;
    return;
  }
  if (randomPlayerIndex !== null) {
    openRoulette(game, game.deadline, game.players.map((_, index) => index), randomPlayerIndex, cents);
    return;
  }
  const lowestBalance = Math.min(...previousBalances);
  game.players.forEach((player, index) => {
    const balance = previousBalances[index];
    if (target === 'last' && balance !== lowestBalance) return;
    const change = cents ?? -Math.round(balance * discountPercent / 100);
    player.score = Math.max(0, player.score + change * unitsPerPoint / centsPerPoint);
  });
  showEventResult(game, game.deadline);
}

function finishPlayerVote(game, time, randomIndex) {
  const totals = game.players.map(() => 0);
  for (const index of Object.values(game.event.votes)) totals[index]++;
  const mostVotes = Math.max(...totals);
  if (mostVotes > 0) {
    const finalists = totals.flatMap((total, index) => total === mostVotes ? [index] : []);
    openRoulette(game, time, finalists, finalists.length === 1 ? 0 : randomIndex(finalists.length), raceEvents.fanFavorite.cents);
    return;
  }
  game.event.description = 'Никто не проголосовал';
  showEventResult(game, time);
}

function finishGame(game, time) {
  game.phase = 'finished';
  game.finishedAt = time;
  game.deadline = null;
  delete game.finalBets;
}

function closeFinalBets(game, time, randomIndex) {
  if (!Object.values(game.finalBets).some(Boolean)) return finishGame(game, time);
  game.finalPocket = randomIndex(roulettePocketCount);
  game.phase = 'final-spin';
  game.deadline = time + finalRouletteTimeMs;
}

function settleFinalBets(game, time) {
  const color = rouletteColor(game.finalPocket);
  for (const player of game.players) {
    player.reportedScore = player.score;
    const bet = game.finalBets[player.id];
    if (bet) {
      const stake = bet.cents * unitsPerPoint / centsPerPoint;
      player.score = Math.max(0, player.score + (bet.color === color ? stake : -stake));
    }
  }
  finishGame(game, time);
}

function advance(game, now, randomIndex) {
  while (game.deadline !== null && now >= game.deadline) {
    if (game.phase === 'prepare') {
      openQuestion(game, game.deadline);
      continue;
    }
    if (game.phase === 'question') {
      closeAnswers(game, game.deadline);
      continue;
    }
    if (game.phase === 'photo-vote') {
      reveal(game, game.deadline);
      continue;
    }
    if (game.phase === 'player-vote') {
      finishPlayerVote(game, game.deadline, randomIndex);
      continue;
    }
    if (game.phase === 'roulette') {
      finishRoulette(game, game.deadline);
      continue;
    }
    if (game.phase === 'final-bet') {
      closeFinalBets(game, game.deadline, randomIndex);
      continue;
    }
    if (game.phase === 'final-spin') {
      settleFinalBets(game, game.deadline);
      continue;
    }
    delete game.photoVotes;
    const roundNumber = game.questionIndex + 1;
    if (game.phase === 'reveal' || game.phase === 'event') {
      delete game.event;
      if (roundNumber < game.questions.length) {
        if (game.phase === 'reveal' && roundNumber === game.nextEventRound) {
          openEvent(game, roundNumber, randomIndex);
          continue;
        }
        if (roundNumber % leaderboardInterval === 0) {
          game.phase = 'leaderboard';
          game.deadline += leaderboardTimeMs;
          continue;
        }
      }
    }
    if (game.phase === 'leaderboard') {
      for (const player of game.players) player.reportedScore = player.score;
    }
    game.questionIndex++;
    game.answers = {};
    if (game.questionIndex < game.questions.length) {
      openRound(game, game.deadline);
    } else if (game.players.some(canBet)) {
      game.phase = 'final-bet';
      game.deadline += finalBetTimeMs;
      game.finalBets = {};
    } else finishGame(game, game.deadline);
  }
}

function playerFor(game, token) {
  return token ? game.players.find(player => player.token === token) : undefined;
}

function playerPhotoUrl(player) {
  return player.hasPhoto ? `/api/game/player-photo/${player.id}.jpg` : null;
}

function playerProfile(player) {
  const profile = { name: player.name, score: balanceInCents(player.score) / centsPerPoint };
  if (player.hasPhoto) profile.photo = playerPhotoUrl(player);
  if (player.mascot) profile.mascot = player.mascot;
  return profile;
}

function standings(players, scoreFor) {
  const ordered = players.map((player, index) => ({ player, score: scoreFor(player, index) }));
  ordered.sort((first, second) => second.score - first.score);
  let place = 0;
  return ordered.map((entry, index) => {
    if (entry.score !== ordered[index - 1]?.score) place = index + 1;
    return { ...entry, place, index };
  });
}

function photoVoteView(game, player, questionId) {
  const files = roundPhotos(game);
  const votes = Object.values(game.photoVotes);
  const result = { votedCount: votes.length, photoCount: files.length };
  let totals;
  if (game.phase === 'reveal') {
    totals = files.map(() => 0);
    for (const index of votes) totals[index]++;
    const mostVotes = Math.max(...totals);
    result.winners = mostVotes ? totals.flatMap((total, index) => total === mostVotes ? [index] : []) : [];
  }
  if (player) {
    result.selected = game.photoVotes[player.id] ?? null;
    result.photos = files.map((_, index) => ({
      index,
      url: `/api/game/photo-vote/${game.sessionId}/${questionId}/${index}`,
      ...(totals && { votes: totals[index] }),
    }));
  }
  return result;
}

function view(game, now, token) {
  const player = playerFor(game, token);
  const state = {
    sessionId: game.sessionId ?? null,
    revision: game.revision ?? 0,
    phase: game.phase,
    serverTime: now,
    deadline: game.deadline,
    pausedAt: game.pausedAt ?? null,
    players: game.players.map(({ name }) => name),
    player: player ? playerProfile(player) : null,
  };
  if (game.phase === 'leaderboard' || game.phase === 'event' || game.phase === 'finished') {
    const finished = game.phase === 'finished';
    const openedAt = finished ? game.finishedAt ?? null : game.deadline - leaderboardTimeMs;
    const event = game.event;
    const ordered = standings(game.players, entry => balanceInCents(entry.score));
    const previous = standings(game.players, (entry, index) => event?.previousBalances[index] ??
      balanceInCents(openedAt === null ? entry.score : entry.reportedScore ?? 0));
    const previousById = new Map(previous.map(entry => [entry.player.id, entry]));
    const leaderboard = {
      roundIndex: Math.min(game.questionIndex + 1, game.questions.length),
      total: game.questions.length,
      openedAt,
      entries: ordered.map(({ player, place }) => {
        const before = previousById.get(player.id);
        return { ...playerProfile(player), place, previousPlace: before.place, previousIndex: before.index, previousScore: before.score / centsPerPoint };
      }),
    };
    if (finished) {
      if (game.finalPocket != null) leaderboard.rouletteColor = rouletteColor(game.finalPocket);
      state.finalLeaderboard = leaderboard;
      state.results = ordered.map(({ player, place }) => ({ place, ...playerProfile(player) }));
      if (game.photoAnswers) state.hasPhotoAnswers = true;
    } else {
      if (event) {
        const { title, description, playerName } = event;
        leaderboard.event = { title, description, playerName };
      }
      state.leaderboard = leaderboard;
    }
  } else if (game.phase === 'final-bet') {
    state.finalBet = { responded: Object.keys(game.finalBets).length, eligible: game.players.filter(canBet).length };
    if (player && Object.hasOwn(game.finalBets, player.id)) state.finalBet.choice = game.finalBets[player.id];
  } else if (game.phase === 'final-spin') {
    state.roulette = {
      title: 'Финальная рулетка', description: 'Ставки сделаны', winner: game.finalPocket, roundIndex: game.questions.length,
      bet: player ? game.finalBets[player.id] ?? null : null,
    };
  } else if (game.phase === 'roulette') {
    const { title, description, roulette } = game.event;
    state.roulette = {
      title, description, winner: roulette.winner, roundIndex: game.questionIndex + 1,
      candidates: roulette.candidates.map(index => game.players[index].name),
    };
  } else if (game.phase === 'player-vote') {
    const { title, description, votes } = game.event;
    state.playerVote = { title, description, roundIndex: game.questionIndex + 1, votedCount: Object.keys(votes).length };
    if (player) {
      state.playerVote.selectedIndex = votes[player.id] ?? null;
      state.playerVote.candidates = game.players.flatMap((candidate, index) => candidate === player ? [] : [{
        index, name: candidate.name, mascot: candidate.mascot, photo: playerPhotoUrl(candidate),
      }]);
    }
  } else if (game.phase === 'lobby') {
    state.playerPhotos = game.players.map(playerPhotoUrl);
    state.playerMascots = game.players.map(player => player.mascot ?? null);
  } else if (game.phase === 'prepare') {
    const question = game.questions[game.questionIndex];
    state.preparing = {
      id: question.id,
      images: questionImages(question).map(filename => mediaUrl(question.id, filename)),
    };
  } else {
    const { id, text, author, format, media, background, backgroundPhoto, answers, videoDurationMs, openAnswer } = game.questions[game.questionIndex];
    const response = player ? game.answers[player.id] ?? null : null;
    state.round = {
      id,
      text,
      author,
      format,
      media: mediaUrl(id, media),
      background: background ?? 'grid',
      backgroundPhoto: mediaUrl(id, backgroundPhoto),
      videoDurationMs,
      openedAt: game.openedAt,
      index: game.questionIndex + 1,
      total: game.questions.length,
      answers: answers.map(answer => answer.text ?? ''),
      answerPhotos: answers.map(answer => mediaUrl(id, answer.photo)),
      multiple: answers.filter(answer => answer.correct).length > 1,
      answeredCount: Object.keys(game.answers).length,
      selected: openAnswer ? null : response,
    };
    if (openAnswer) {
      state.round.answerMode = openAnswer.type;
      state.round.response = response;
    }
    if (game.photoVotes) state.round.photoVote = photoVoteView(game, player, id);
    if (game.phase === 'reveal') {
      state.round.correct = answers.flatMap((answer, index) => answer.correct ? [index] : []);
      if (openAnswer?.type === 'text') state.round.referenceText = openAnswer.text;
      if (openAnswer?.type === 'photo') state.round.referencePhoto = mediaUrl(id, openAnswer.photo);
    }
  }
  return state;
}

async function loadQuestions(dataDirectory) {
  const questions = (await listQuestions(dataDirectory)).map(({ ownerKey, ...question }) => question);
  for (const saved of questions) {
    if (saved.format === 'video' && !saved.videoDurationMs) {
      try {
        const bytes = await readFile(join(dataDirectory, saved.id, saved.media));
        saved.videoDurationMs = (await inspectVideo(bytes)).durationMs;
      } catch {
        throw new HttpError(`У сохранённого видеовопроса ${saved.id} не удалось прочитать ролик.`, 409);
      }
    }
  }
  return questions;
}

export function createGame({ dataDirectory, hostCode, now, randomIndex = randomInt, initiallyActive = true }) {
  const filename = join(dataDirectory, 'game.json');
  const photosDirectory = join(dataDirectory, 'player-photos');
  const photoAnswersDirectory = join(dataDirectory, 'photo-answers');
  const photoPath = id => join(photosDirectory, `${id}.jpg`);
  const hostDigest = digest(hostCode);
  const subscribers = new Set();
  let current;
  let queue = Promise.resolve();
  let liveClock = false;
  let advanceTimer;
  let changeTimer;

  const isActive = game => game.active ?? initiallyActive;
  const canCollect = game => !isActive(game) || game.phase === 'lobby';
  const availability = game => ({ active: isActive(game), open: canCollect(game), sessionId: game.sessionId ?? null });

  function verifyOrganizer(code) {
    if (typeof code !== 'string' || !timingSafeEqual(digest(code), hostDigest)) {
      throw new HttpError('Проверь код организатора.', 403);
    }
  }

  async function save(next) {
    next.revision = (current.revision ?? 0) + 1;
    const urgent = next.sessionId !== current.sessionId || next.phase !== current.phase ||
      next.deadline !== current.deadline || next.pausedAt !== current.pausedAt || isActive(next) !== isActive(current);
    await mkdir(dataDirectory, { recursive: true });
    await writeFile(`${filename}.pending`, JSON.stringify(next), { mode: 0o600 });
    await rename(`${filename}.pending`, filename);
    current = next;
    if (urgent) {
      scheduleAdvance();
      publish(true);
    } else if (subscribers.size && !changeTimer) {
      changeTimer = setTimeout(() => publish(false), 250);
      changeTimer.unref();
    }
  }

  function publish(urgent) {
    clearTimeout(changeTimer);
    changeTimer = undefined;
    const change = { revision: current.revision ?? 0, urgent, ...(!isActive(current) && { active: false }) };
    for (const listener of subscribers) listener(change);
  }

  function scheduleAdvance(minimumDelay = 0) {
    clearTimeout(advanceTimer);
    if (!liveClock || current?.deadline == null || !isActive(current) || current.pausedAt != null) return;
    const delay = Math.min(2 ** 31 - 1, Math.max(minimumDelay, current.deadline - now()));
    advanceTimer = setTimeout(async () => {
      try {
        await run(() => {});
        scheduleAdvance();
      } catch (error) {
        console.error(error);
        scheduleAdvance(1_000);
      }
    }, delay);
    advanceTimer.unref();
  }

  async function finishReset() {
    if (current.resetPending === 'clear') await clearQuestions(dataDirectory);
    await rm(photosDirectory, { recursive: true, force: true });
    await rm(photoAnswersDirectory, { recursive: true, force: true });
    const next = { ...current };
    delete next.resetPending;
    await save(next);
  }

  async function resetLobby(time, mode) {
    // Persist the reset before deleting files so an interrupted cleanup can resume.
    await save({ ...newLobby(), active: isActive(current), resetPending: mode });
    await finishReset();
    return view(current, time);
  }

  function run(action) {
    // shortcut: serialize writes in one process, switch to transactions before running multiple replicas.
    const result = queue.then(async () => {
      if (!current) {
        current = await readFile(filename, 'utf8').then(JSON.parse).catch(error => {
          if (error.code !== 'ENOENT') throw error;
          return newLobby();
        });
        scheduleAdvance();
      }
      if (current.resetPending) await finishReset();
      const time = now();
      if (!isActive(current) && current.pausedAt == null && current.deadline != null) {
        // Pause rounds saved before activation was introduced when starting in collection mode.
        await save({ ...current, pausedAt: time, pausedForInactivity: true });
      }
      if (isActive(current) && current.pausedAt == null && current.deadline !== null && time >= current.deadline) {
        const next = structuredClone(current);
        advance(next, time, randomIndex);
        await save(next);
      }
      return action(current, time);
    });
    queue = result.catch(() => {});
    return result;
  }

  function runWhenActive(action) {
    return run((game, time) => {
      if (!isActive(game)) throw new HttpError('Игра пока недоступна.', 423);
      return action(game, time);
    });
  }

  async function findQuestion(id, ownerKey) {
    const question = await readQuestion(dataDirectory, id);
    if (ownerKey !== undefined && question?.ownerKey !== ownerKey) {
      throw new HttpError('Вопрос не найден.', 404);
    }
    return question;
  }

  function requireEditableQuestion(game, id) {
    if (game.phase !== 'lobby' && game.phase !== 'finished' && game.questions.some(question => question.id === id)) {
      throw new HttpError('Этот вопрос используется в текущей игре. Изменения доступны после итогов.', 409);
    }
  }

  return {
    availability: () => run(availability),
    setActive: active => run(async (game, time) => {
      if (typeof active !== 'boolean') throw new HttpError('Выбери режим игры.');
      if (active === isActive(game)) return availability(game);
      const next = { ...game, active };
      if (!active && next.deadline != null && next.pausedAt == null) {
        next.pausedAt = time;
        next.pausedForInactivity = true;
      } else if (active && next.pausedForInactivity) {
        resumeGame(next, time);
        delete next.pausedForInactivity;
      }
      await save(next);
      return availability(next);
    }),
    assertActive: () => runWhenActive(() => {}),
    state: token => runWhenActive((game, time) => view(game, time, token)),
    subscribe: listener => runWhenActive(game => {
      subscribers.add(listener);
      return { revision: game.revision ?? 0, unsubscribe: () => subscribers.delete(listener) };
    }),
    useLiveClock(enabled) {
      liveClock = enabled && now === Date.now;
      if (!enabled) {
        clearTimeout(changeTimer);
        changeTimer = undefined;
      }
      scheduleAdvance();
    },
    listQuestions: ownerKey => run(async () => {
      const questions = await listQuestions(dataDirectory);
      return ownerKey === undefined ? questions : questions.filter(question => question.ownerKey === ownerKey);
    }),
    readQuestion: (id, ownerKey) => run(async () => {
      const saved = await findQuestion(id, ownerKey);
      if (!saved) return null;
      const { ownerKey: _, ...question } = saved;
      return question;
    }),

    media: (id, filename) => runWhenActive(game => {
      const question = game.questions[game.questionIndex];
      if (game.phase === 'prepare') {
        if (question?.id !== id || !questionImages(question).includes(filename)) {
          throw new HttpError('Вложение не найдено.', 404);
        }
        return join(dataDirectory, id, filename);
      }
      const revealedReference = game.phase === 'reveal' && question?.openAnswer?.photo === filename;
      if (!question || question.id !== id ||
          (!revealedReference && question.media !== filename && question.backgroundPhoto !== filename &&
            !question.answers.some(answer => answer.photo === filename))) {
        throw new HttpError('Вложение не найдено.', 404);
      }
      return join(dataDirectory, id, filename);
    }),

    playerPhoto: id => runWhenActive(game => {
      if (!game.players.some(player => player.id === id && player.hasPhoto)) {
        throw new HttpError('Фото игрока не найдено.', 404);
      }
      return photoPath(id);
    }),

    photoAnswers: code => runWhenActive(game => {
      verifyOrganizer(code);
      if (game.phase !== 'finished') throw new HttpError('Фотоответы доступны после игры.', 409);
      return game.questions.flatMap((question, index) => game.players.flatMap(player =>
        game.photoAnswers?.[question.id]?.[player.id] ? [{
          questionId: question.id, playerId: player.id, playerName: player.name,
          question: question.text || `Вопрос ${index + 1}`,
        }] : []));
    }),

    photoAnswer: ({ code, questionId, playerId }) => runWhenActive(game => {
      verifyOrganizer(code);
      if (game.phase !== 'finished') throw new HttpError('Фотоответы доступны после игры.', 409);
      const question = game.questions.find(question => question.id === questionId);
      const player = game.players.find(player => player.id === playerId);
      const filename = question && player && game.photoAnswers?.[question.id]?.[player.id];
      if (!filename) throw new HttpError('Фотоответ не найден.', 404);
      return join(photoAnswersDirectory, filename);
    }),

    votingPhoto: (sessionId, questionId, index, token) => runWhenActive(game => {
      if (!playerFor(game, token)) throw new HttpError('Фото доступны участникам игры.', 403);
      const filename = currentPhotoVote(game, sessionId, questionId) && roundPhotos(game)[index];
      if (!filename) throw new HttpError('Фотоответ не найден.', 404);
      return join(photoAnswersDirectory, filename);
    }),

    voteForPhoto: ({ sessionId, questionId, index }, token) => runWhenActive(async (game, time) => {
      const player = playerFor(game, token);
      if (!player) throw new HttpError('Голосовать могут участники игры.', 403);
      if (!currentPhotoVote(game, sessionId, questionId)) throw new HttpError('Голосование уже закрыто.', 409);
      if (!Number.isInteger(index) || index < 0 || index >= roundPhotos(game).length) {
        throw new HttpError('Выбери один из фотоответов.');
      }
      if (game.photoVotes[player.id] === index) return view(game, time, token);
      if (game.phase !== 'photo-vote') throw new HttpError('Голосование уже закрыто.', 409);
      if (Object.hasOwn(game.photoVotes, player.id)) throw new HttpError('Твой голос уже принят.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      next.photoVotes[player.id] = index;
      if (Object.keys(next.photoVotes).length === next.players.length) reveal(next, time);
      await save(next);
      return view(next, time, token);
    }),

    voteForPlayer: ({ sessionId, roundIndex, index }, token) => runWhenActive(async (game, time) => {
      const player = playerFor(game, token);
      if (!player) throw new HttpError('Голосовать могут участники игры.', 403);
      const votes = game.event?.votes;
      if (!votes || (game.sessionId ?? null) !== sessionId || game.questionIndex + 1 !== roundIndex) {
        throw new HttpError('Голосование уже закрыто.', 409);
      }
      if (!Number.isInteger(index) || !game.players[index] || game.players[index] === player) {
        throw new HttpError('Выбери другого игрока.');
      }
      if (votes[player.id] === index) return view(game, time, token);
      if (game.phase !== 'player-vote') throw new HttpError('Голосование уже закрыто.', 409);
      if (Object.hasOwn(votes, player.id)) throw new HttpError('Твой голос уже принят.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      next.event.votes[player.id] = index;
      if (Object.keys(next.event.votes).length === next.players.length) finishPlayerVote(next, time, randomIndex);
      await save(next);
      return view(next, time, token);
    }),

    collect: saveQuestion => run(game => {
      if (!canCollect(game)) throw new HttpError('Игра уже началась. Приём вопросов закрыт.', 409);
      return saveQuestion();
    }),

    updateQuestion: (id, ownerKey, update) => run(async game => {
      const question = await findQuestion(id, ownerKey);
      requireEditableQuestion(game, id);
      await update(question);
    }),

    removeQuestion: (id, ownerKey) => run(async game => {
      if (ownerKey !== undefined) await findQuestion(id, ownerKey);
      requireEditableQuestion(game, id);
      const removed = join(dataDirectory, `.deleted-${randomUUID()}`);
      await rename(join(dataDirectory, id), removed).catch(error => {
        if (error.code === 'ENOENT') throw new HttpError('Вопрос не найден.', 404);
        throw error;
      });
      await rm(removed, { recursive: true, force: true }).catch(console.error);
    }),

    join: ({ name, photo, mascot }, token) => runWhenActive(async (game, time) => {
      const existing = playerFor(game, token);
      if (existing) return { token, state: view(game, time, token) };
      if (game.phase !== 'lobby') throw new HttpError('Игра уже началась. Вход для новых игроков закрыт.', 409);
      if (typeof name !== 'string' || name.trim().length < 2 || name.length > 32) {
        throw new HttpError('Введи имя длиной от 2 до 32 символов.');
      }
      if (mascot !== undefined && !mascots.has(mascot)) throw new HttpError('Выбери маскота из списка.');
      const nickname = name.trim();
      if (game.players.some(player => player.name.toLowerCase() === nickname.toLowerCase())) {
        throw new HttpError('Это имя уже занято. Добавь к нему фамилию или прозвище.', 409);
      }
      if (game.players.length >= maxPlayers) throw new HttpError('Лобби заполнено.', 409);
      const next = structuredClone(game);
      const newToken = randomBytes(32).toString('base64url');
      const newPlayer = { id: randomUUID(), token: newToken, name: nickname, score: 0 };
      if (mascot) newPlayer.mascot = mascot;
      next.players.push(newPlayer);
      try {
        if (photo) {
          await mkdir(photosDirectory, { recursive: true, mode: 0o700 });
          await writeFile(photoPath(newPlayer.id), photo, { mode: 0o600 });
          newPlayer.hasPhoto = true;
        }
        await save(next);
      } catch (error) {
        if (photo) await rm(photoPath(newPlayer.id), { force: true }).catch(console.error);
        throw error;
      }
      return { token: newToken, state: view(next, time, newToken) };
    }),

    start: code => runWhenActive(async game => {
      verifyOrganizer(code);
      if (game.phase !== 'lobby') throw new HttpError('Игра уже началась.', 409);
      if (!game.players.length) throw new HttpError('Дождись хотя бы одного игрока.', 409);
      const questions = await loadQuestions(dataDirectory);
      if (!questions.length) {
        throw new HttpError('Добавь хотя бы один вопрос.', 409);
      }
      const started = now();
      const next = { ...game, questions, questionIndex: 0, nextEventRound: 2 + randomIndex(2) };
      openRound(next, started);
      await save(next);
      return view(next, started);
    }),

    setPaused: ({ code, sessionId, paused }, organizerSession) => runWhenActive(async (game, time) => {
      if (organizerSession === undefined || organizerSession !== (game.sessionId ?? null)) verifyOrganizer(code);
      if (typeof paused !== 'boolean') throw new HttpError('Выбери действие с игрой.');
      if (sessionId !== (game.sessionId ?? null) || game.deadline === null) {
        throw new HttpError('Управлять паузой можно только в текущей игре.', 409);
      }
      if (paused === (game.pausedAt != null)) return view(game, time);

      const next = { ...game };
      if (paused) next.pausedAt = time;
      else resumeGame(next, time);
      await save(next);
      return view(next, time);
    }),

    reset: ({ code, sessionId }) => runWhenActive(async (game, time) => {
      verifyOrganizer(code);
      if (game.phase !== 'finished' || sessionId !== (game.sessionId ?? null)) {
        throw new HttpError('Начать заново можно с экрана итогов текущей игры.', 409);
      }
      return resetLobby(time, 'restart');
    }),

    adminReset: ({ sessionId, mode }) => run((game, time) => {
      if (mode !== 'restart' && mode !== 'clear') throw new HttpError('Выбери вариант сброса.');
      if (sessionId !== (game.sessionId ?? null)) {
        throw new HttpError('Игра уже изменилась. Открой сброс ещё раз.', 409);
      }
      return resetLobby(time, mode);
    }),

    placeFinalBet: ({ sessionId, bet }, token) => runWhenActive(async (game, time) => {
      const player = playerFor(game, token);
      if (!player) throw new HttpError('Ставки доступны участникам игры.', 403);
      if (sessionId !== (game.sessionId ?? null) || !game.finalBets) throw new HttpError('Приём ставок закрыт.', 409);
      if (Object.hasOwn(game.finalBets, player.id)) {
        const previous = game.finalBets[player.id];
        if (previous === null ? bet === null : previous.color === bet?.color && previous.cents === bet?.cents) return view(game, time, token);
        throw new HttpError('Твой выбор уже принят.', 409);
      }
      if (game.phase !== 'final-bet') throw new HttpError('Приём ставок закрыт.', 409);
      requireRunningGame(game);
      if (!canBet(player)) throw new HttpError('У тебя нет баланса для ставки.', 409);
      if (bet !== null && (!bet || typeof bet.color !== 'string' || !Object.hasOwn(rouletteColors, bet.color) ||
          !Number.isSafeInteger(bet.cents) || bet.cents <= 0 || bet.cents > balanceInCents(player.score))) {
        throw new HttpError('Выбери цвет и укажи ставку в пределах своего баланса.');
      }

      const next = structuredClone(game);
      next.finalBets[player.id] = bet === null ? null : { color: bet.color, cents: bet.cents };
      if (Object.keys(next.finalBets).length === next.players.filter(canBet).length) closeFinalBets(next, time, randomIndex);
      await save(next);
      return view(next, time, token);
    }),

    answer: ({ questionId, selected, responseText, responsePhoto }, token) => runWhenActive(async (game, time) => {
      const player = playerFor(game, token);
      if (!player) throw new HttpError('Для ответа нужно войти в лобби до начала игры.', 403);
      const question = game.questions[game.questionIndex];
      if (!question || question.id !== questionId) throw new HttpError('Этот вопрос уже закрыт.', 409);
      if (Object.hasOwn(game.answers, player.id)) return view(game, time, token);
      if (game.phase !== 'question') throw new HttpError('Время на ответ вышло.', 409);
      requireRunningGame(game);

      const next = structuredClone(game);
      let filename;
      if (question.openAnswer?.type === 'text') {
        if (typeof responseText !== 'string' || responseText.length > maxOpenAnswerLength || !responseText.trim()) {
          throw new HttpError(`Введи ответ длиной от 1 до ${maxOpenAnswerLength} символов.`);
        }
        next.answers[player.id] = responseText.trim().toWellFormed();
      } else if (question.openAnswer?.type === 'photo') {
        if (!responsePhoto) throw new HttpError('Прикрепи фото в качестве ответа.');
        filename = `${question.id}-${player.id}.${responsePhoto.extension}`;
        next.photoAnswers ??= {};
        next.photoAnswers[question.id] ??= {};
        next.photoAnswers[question.id][player.id] = filename;
        next.answers[player.id] = true;
      } else {
        const multiple = question.answers.filter(answer => answer.correct).length > 1;
        if (!Array.isArray(selected) || !selected.length || (!multiple && selected.length !== 1) ||
            selected.length > question.answers.length || new Set(selected).size !== selected.length ||
            selected.some(index => !Number.isInteger(index) || index < 0 || index >= question.answers.length)) {
          throw new HttpError('Выбери подходящий вариант ответа.');
        }
        next.answers[player.id] = selected;
      }
      try {
        if (filename) {
          await mkdir(photoAnswersDirectory, { recursive: true, mode: 0o700 });
          await writeFile(join(photoAnswersDirectory, filename), responsePhoto.bytes, { mode: 0o600 });
        }
        if (Object.keys(next.answers).length === next.players.length) closeAnswers(next, time);
        await save(next);
      } catch (error) {
        if (filename) await rm(join(photoAnswersDirectory, filename), { force: true }).catch(console.error);
        throw error;
      }
      return view(next, time, token);
    }),
  };
}
