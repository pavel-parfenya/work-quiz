import {
  finalBetTimeMs,
  finalRouletteTimeMs,
  leaderboardInterval,
  leaderboardTimeMs,
  photoVoteTimeMs,
  questionPrepareTimeMs,
  questionTimeMs,
  revealTimeMs,
  rouletteColor,
  roulettePocketCount,
  videoAnswerDurationMs,
  videoQuestionDurationMs,
} from '@work-quiz/shared';
import { type GameState, getRoundPhotos } from '../game.types';
import { finishPlayerVote, finishRoulette, openEvent } from './events.rules';
import { canPlayerBet, centsToScoreUnits, questionImages, scoreAnswer } from './scoring.rules';

export function resumeGame(game: GameState, time: number): void {
  if (game.pausedAt == null || game.deadline === null) return;
  const duration = Math.max(0, time - game.pausedAt);
  game.deadline += duration;
  if (game.openedAt != null) game.openedAt += duration;
  if (game.revealedAt != null) game.revealedAt += duration;
  delete game.pausedAt;
}

export function revealRound(game: GameState, time: number): void {
  const question = game.questions[game.questionIndex];
  if (question) {
    for (const player of game.players) {
      player.score += scoreAnswer(question, game.answers[player.id]);
    }
  }
  game.phase = 'reveal';
  game.revealedAt = time;
  const answerVideoMs = !game.photoVotes
    ? videoAnswerDurationMs(question?.videoDurationMs, question?.videoPauseAtMs)
    : 0;
  game.deadline = time + revealTimeMs + answerVideoMs;
}

export function closeAnswers(game: GameState, time: number): void {
  if (getRoundPhotos(game).length) {
    game.phase = 'photo-vote';
    game.photoVotes = {};
    game.deadline = time + photoVoteTimeMs;
    return;
  }
  revealRound(game, time);
}

export function openQuestion(game: GameState, time: number): void {
  const question = game.questions[game.questionIndex];
  game.phase = 'question';
  game.openedAt = time;
  delete game.revealedAt;
  game.deadline =
    time + questionTimeMs + videoQuestionDurationMs(question?.videoDurationMs, question?.videoPauseAtMs);
}

export function openRound(game: GameState, time: number): void {
  const question = game.questions[game.questionIndex];
  if (!question || !questionImages(question).length) {
    openQuestion(game, time);
    return;
  }
  game.phase = 'prepare';
  game.deadline = time + questionPrepareTimeMs;
  delete game.openedAt;
  delete game.revealedAt;
}

export function finishGame(game: GameState, time: number): void {
  game.phase = 'finished';
  game.finishedAt = time;
  game.deadline = null;
  delete game.finalBets;
}

export function closeFinalBets(
  game: GameState,
  time: number,
  randomIndex: (limit: number) => number,
): void {
  if (!Object.values(game.finalBets ?? {}).some(Boolean)) {
    finishGame(game, time);
    return;
  }
  game.finalPocket = randomIndex(roulettePocketCount);
  game.phase = 'final-spin';
  game.deadline = time + finalRouletteTimeMs;
}

export function settleFinalBets(game: GameState, time: number): void {
  const winningColor = rouletteColor(game.finalPocket ?? 0);
  for (const player of game.players) {
    player.reportedScore = player.score;
    const bet = game.finalBets?.[player.id];
    if (bet) {
      const stake = centsToScoreUnits(bet.cents);
      player.score = Math.max(0, player.score + (bet.color === winningColor ? stake : -stake));
    }
  }
  finishGame(game, time);
}

function advancePostRound(
  game: GameState,
  deadline: number,
  randomIndex: (limit: number) => number,
): void {
  delete game.photoVotes;
  const roundNumber = game.questionIndex + 1;

  if (game.phase === 'reveal' || game.phase === 'event') {
    const previousPhase = game.phase;
    delete game.event;
    if (roundNumber < game.questions.length) {
      if (previousPhase === 'reveal' && roundNumber === game.nextEventRound) {
        openEvent(game, roundNumber, randomIndex);
        return;
      }
      if (roundNumber % leaderboardInterval === 0) {
        game.phase = 'leaderboard';
        game.deadline = deadline + leaderboardTimeMs;
        return;
      }
    }
  }

  if (game.phase === 'leaderboard') {
    for (const player of game.players) {
      player.reportedScore = player.score;
    }
  }

  game.questionIndex += 1;
  game.answers = {};
  if (game.questionIndex < game.questions.length) {
    openRound(game, deadline);
    return;
  }
  if (game.players.some(canPlayerBet)) {
    game.phase = 'final-bet';
    game.deadline = deadline + finalBetTimeMs;
    game.finalBets = {};
    return;
  }
  finishGame(game, deadline);
}

export function advanceGame(
  game: GameState,
  now: number,
  randomIndex: (limit: number) => number,
): void {
  while (game.deadline !== null && now >= game.deadline) {
    const deadline = game.deadline;
    switch (game.phase) {
      case 'prepare':
        openQuestion(game, deadline);
        break;
      case 'question':
        closeAnswers(game, deadline);
        break;
      case 'photo-vote':
        revealRound(game, deadline);
        break;
      case 'player-vote':
        finishPlayerVote(game, deadline, randomIndex);
        break;
      case 'roulette':
        finishRoulette(game, deadline);
        break;
      case 'final-bet':
        closeFinalBets(game, deadline, randomIndex);
        break;
      case 'final-spin':
        settleFinalBets(game, deadline);
        break;
      default:
        advancePostRound(game, deadline, randomIndex);
        break;
    }
  }
}
