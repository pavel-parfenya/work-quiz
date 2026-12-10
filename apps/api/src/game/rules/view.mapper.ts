import {
  centsPerPoint,
  leaderboardTimeMs,
  rouletteColor,
  type GameStateView,
  type LeaderboardView,
  type PhotoVoteView,
  type PlayerProfile,
  type RoundView,
} from '@work-quiz/shared';
import {
  findPlayerByToken,
  getRoundPhotos,
  type GameState,
  type PlayerRecord,
} from '../game.types';
import { balanceInCents, canPlayerBet, questionImages } from './scoring.rules';

interface RankedPlayer {
  readonly player: PlayerRecord;
  readonly score: number;
  readonly place: number;
  readonly index: number;
}

export function mediaUrl(id: string, filename: string | null | undefined): string | null {
  return filename ? `/api/game/media/${id}/${filename}` : null;
}

export function playerPhotoUrl(player: PlayerRecord): string | null {
  return player.hasPhoto ? `/api/game/player-photo/${player.id}.jpg` : null;
}

function toPlayerProfile(player: PlayerRecord): PlayerProfile {
  const profile: PlayerProfile = {
    name: player.name,
    score: balanceInCents(player.score) / centsPerPoint,
  };
  if (player.hasPhoto) profile.photo = playerPhotoUrl(player);
  if (player.mascot) profile.mascot = player.mascot;
  return profile;
}

function buildStandings(
  players: PlayerRecord[],
  scoreFor: (player: PlayerRecord, index: number) => number,
): RankedPlayer[] {
  const ordered = players.map((player, index) => ({ player, score: scoreFor(player, index) }));
  ordered.sort((first, second) => second.score - first.score);
  let place = 0;
  return ordered.map((entry, index) => {
    if (entry.score !== ordered[index - 1]?.score) place = index + 1;
    return { ...entry, place, index };
  });
}

function buildPhotoVoteView(
  game: GameState,
  player: PlayerRecord | undefined,
  questionId: string,
): PhotoVoteView {
  const files = getRoundPhotos(game);
  const votes = Object.values(game.photoVotes ?? {});
  const result: PhotoVoteView = { votedCount: votes.length, photoCount: files.length };

  let totals: number[] | undefined;
  if (game.phase === 'reveal') {
    totals = files.map(() => 0);
    for (const index of votes) {
      if (totals[index] !== undefined) totals[index] += 1;
    }
    const mostVotes = totals.length ? Math.max(...totals) : 0;
    result.winners = mostVotes
      ? totals.flatMap((total, index) => (total === mostVotes ? [index] : []))
      : [];
  }

  if (player) {
    result.selected = game.photoVotes?.[player.id] ?? null;
    result.photos = files.map((_, index) => ({
      index,
      url: `/api/game/photo-vote/${game.sessionId}/${questionId}/${index}`,
      ...(totals !== undefined && { votes: totals[index] }),
    }));
  }
  return result;
}

function populateLeaderboardView(game: GameState, state: GameStateView): void {
  const finished = game.phase === 'finished';
  const openedAt = finished
    ? (game.finishedAt ?? null)
    : (game.deadline !== null ? game.deadline - leaderboardTimeMs : null);
  const event = game.event;
  const ordered = buildStandings(game.players, entry => balanceInCents(entry.score));
  const previous = buildStandings(
    game.players,
    (entry, index) =>
      event?.previousBalances[index] ??
      balanceInCents(openedAt === null ? entry.score : (entry.reportedScore ?? 0)),
  );
  const previousById = new Map(previous.map(entry => [entry.player.id, entry]));

  const leaderboard: LeaderboardView = {
    roundIndex: Math.min(game.questionIndex + 1, game.questions.length),
    total: game.questions.length,
    openedAt,
    entries: ordered.map(({ player, place }) => {
      const before = previousById.get(player.id);
      return {
        ...toPlayerProfile(player),
        place,
        previousPlace: before?.place ?? place,
        previousIndex: before?.index ?? 0,
        previousScore: (before?.score ?? 0) / centsPerPoint,
      };
    }),
  };

  if (finished) {
    if (game.finalPocket != null) leaderboard.rouletteColor = rouletteColor(game.finalPocket);
    state.finalLeaderboard = leaderboard;
    state.results = ordered.map(({ player, place }) => ({ place, ...toPlayerProfile(player) }));
    if (game.photoAnswers) state.hasPhotoAnswers = true;
    return;
  }

  if (event) {
    leaderboard.event = {
      title: event.title,
      description: event.description,
      playerName: event.playerName,
    };
  }
  state.leaderboard = leaderboard;
}

function buildRoundView(game: GameState, player: PlayerRecord | undefined): RoundView | undefined {
  const question = game.questions[game.questionIndex];
  if (!question) return undefined;
  const {
    id,
    text,
    author,
    format,
    media,
    answerMedia,
    background,
    backgroundPhoto,
    answers,
    videoDurationMs,
    videoPauseAtMs,
    openAnswer,
  } = question;
  const response = player ? (game.answers[player.id] ?? null) : null;
  const correctCount = openAnswer ? 0 : answers.filter(answer => answer.correct).length;

  const round: RoundView = {
    id,
    text,
    author,
    format,
    media: mediaUrl(id, media),
    background: background ?? 'grid',
    backgroundPhoto: mediaUrl(id, backgroundPhoto),
    videoDurationMs,
    ...(videoPauseAtMs !== undefined && { videoPauseAtMs }),
    openedAt: game.openedAt,
    index: game.questionIndex + 1,
    total: game.questions.length,
    answers: answers.map(answer => answer.text ?? ''),
    answerPhotos: answers.map(answer => mediaUrl(id, answer.photo)),
    multiple: correctCount > 1,
    ...(correctCount > 1 && { correctCount }),
    answeredCount: Object.keys(game.answers).length,
    selected: openAnswer ? null : (Array.isArray(response) ? response : null),
  };

  if (openAnswer) {
    round.answerMode = openAnswer.type;
    round.response = response;
  }
  if (game.photoVotes) {
    round.photoVote = buildPhotoVoteView(game, player, id);
  }
  if (game.phase === 'reveal') {
    if (game.revealedAt !== undefined) round.revealedAt = game.revealedAt;
    round.correct = answers.flatMap((answer, index) => (answer.correct ? [index] : []));
    if (format === 'photo' && answerMedia) round.answerMedia = mediaUrl(id, answerMedia);
    if (openAnswer?.type === 'text') round.referenceText = openAnswer.text;
    if (openAnswer?.type === 'photo') round.referencePhoto = mediaUrl(id, openAnswer.photo);
  }
  return round;
}

export function buildGameView(game: GameState, now: number, token?: string): GameStateView {
  const player = findPlayerByToken(game, token);
  const state: GameStateView = {
    sessionId: game.sessionId ?? null,
    revision: game.revision ?? 0,
    phase: game.phase,
    serverTime: now,
    deadline: game.deadline,
    pausedAt: game.pausedAt ?? null,
    players: game.players.map(({ name }) => name),
    player: player ? toPlayerProfile(player) : null,
  };

  switch (game.phase) {
    case 'leaderboard':
    case 'event':
    case 'finished':
      populateLeaderboardView(game, state);
      return state;

    case 'final-bet': {
      const bets = game.finalBets ?? {};
      state.finalBet = {
        responded: Object.keys(bets).length,
        eligible: game.players.filter(canPlayerBet).length,
      };
      if (player && Object.hasOwn(bets, player.id)) {
        state.finalBet.choice = bets[player.id];
      }
      return state;
    }

    case 'final-spin':
      state.roulette = {
        title: 'Финальная рулетка',
        description: 'Ставки сделаны',
        winner: game.finalPocket ?? 0,
        roundIndex: game.questions.length,
        bet: player ? (game.finalBets?.[player.id] ?? null) : null,
      };
      return state;

    case 'roulette':
      if (game.event?.roulette) {
        const { title, description, roulette } = game.event;
        state.roulette = {
          title,
          description,
          winner: roulette.winner,
          roundIndex: game.questionIndex + 1,
          candidates: roulette.candidates.map(index => game.players[index]?.name ?? ''),
        };
      }
      return state;

    case 'player-vote':
      if (game.event?.votes) {
        const { title, description, votes } = game.event;
        state.playerVote = {
          title,
          description,
          roundIndex: game.questionIndex + 1,
          votedCount: Object.keys(votes).length,
        };
        if (player) {
          state.playerVote.selectedIndex = votes[player.id] ?? null;
          state.playerVote.candidates = game.players.flatMap((candidate, index) =>
            candidate === player
              ? []
              : [{ index, name: candidate.name, mascot: candidate.mascot, photo: playerPhotoUrl(candidate) }],
          );
        }
      }
      return state;

    case 'lobby':
      state.playerPhotos = game.players.map(playerPhotoUrl);
      state.playerMascots = game.players.map(entry => entry.mascot ?? null);
      return state;

    case 'prepare': {
      const question = game.questions[game.questionIndex];
      if (question) {
        state.preparing = {
          id: question.id,
          images: questionImages(question)
            .map(filename => mediaUrl(question.id, filename))
            .filter((url): url is string => url !== null),
        };
      }
      return state;
    }

    case 'question':
    case 'photo-vote':
    case 'reveal':
      state.round = buildRoundView(game, player);
      return state;
  }
}
