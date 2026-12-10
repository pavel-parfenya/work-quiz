import type { OpenAnswerType, QuestionBackground, QuestionFormat, RouletteColor } from './formats';

export interface QuestionAnswerOption {
  text?: string;
  photo?: string;
  correct: boolean;
}

export interface QuestionOpenAnswer {
  type: OpenAnswerType;
  text?: string;
  photo?: string | null;
}

export interface PublicQuestion {
  id: string;
  submittedAt: string;
  author?: string;
  category?: string;
  format: QuestionFormat;
  text: string;
  media: string | null;
  answerMedia?: string | null;
  background?: QuestionBackground;
  backgroundPhoto: string | null;
  answers: QuestionAnswerOption[];
  videoDurationMs?: number;
  videoPauseAtMs?: number;
  openAnswer?: QuestionOpenAnswer;
}

export interface AuthorQuestionSummary {
  id: string;
  text: string;
  category?: string;
  format: QuestionFormat;
  submittedAt: string;
}

export interface AdminQuestionSummary extends AuthorQuestionSummary {
  author?: string;
}

export interface CategoriesResponse {
  categories: string[];
}

export interface AdminCategoryCreateResponse extends CategoriesResponse {
  category: string;
}

export interface QuestionCollectionStatus {
  active: boolean;
  open: boolean;
}

export interface AuthorSessionResponse {
  author: string | null;
}

export interface AdminActivationResponse {
  active: boolean;
  sessionId: string | null;
}

export interface AdminOrganizerCodeResponse {
  custom: boolean;
}

export type AdminResetMode = 'restart' | 'clear';

export type GamePhase =
  | 'lobby'
  | 'prepare'
  | 'question'
  | 'photo-vote'
  | 'reveal'
  | 'player-vote'
  | 'roulette'
  | 'event'
  | 'leaderboard'
  | 'final-bet'
  | 'final-spin'
  | 'finished';

export interface PlayerProfile {
  name: string;
  score: number;
  photo?: string | null;
  mascot?: string;
}

export interface LeaderboardEventSummary {
  title: string;
  description: string;
  playerName: string | null;
}

export interface LeaderboardEntry extends PlayerProfile {
  place: number;
  previousPlace: number;
  previousIndex: number;
  previousScore: number;
}

export interface LeaderboardView {
  roundIndex: number;
  total: number;
  openedAt: number | null;
  entries: LeaderboardEntry[];
  event?: LeaderboardEventSummary;
  rouletteColor?: RouletteColor;
}

export interface FinalResultEntry extends PlayerProfile {
  place: number;
}

export interface FinalBetChoice {
  color: RouletteColor;
  cents: number;
}

export interface FinalBetView {
  responded: number;
  eligible: number;
  choice?: FinalBetChoice | null;
}

export interface RouletteView {
  title: string;
  description: string;
  winner: number;
  roundIndex: number;
  candidates?: string[];
  bet?: FinalBetChoice | null;
}

export interface PlayerVoteCandidate {
  index: number;
  name: string;
  mascot?: string;
  photo: string | null;
}

export interface PlayerVoteView {
  title: string;
  description: string;
  roundIndex: number;
  votedCount: number;
  selectedIndex?: number | null;
  candidates?: PlayerVoteCandidate[];
}

export interface PreparingView {
  id: string;
  images: string[];
}

export interface PhotoVoteItem {
  index: number;
  url: string;
  votes?: number;
}

export interface PhotoVoteView {
  votedCount: number;
  photoCount: number;
  winners?: number[];
  selected?: number | null;
  photos?: PhotoVoteItem[];
}

export type PlayerResponseValue = number[] | string | boolean | null;

export interface RoundView {
  id: string;
  text: string;
  author?: string;
  format: QuestionFormat;
  media: string | null;
  answerMedia?: string | null;
  background: QuestionBackground;
  backgroundPhoto: string | null;
  videoDurationMs?: number;
  videoPauseAtMs?: number;
  openedAt?: number;
  revealedAt?: number;
  index: number;
  total: number;
  answers: string[];
  answerPhotos: Array<string | null>;
  multiple: boolean;
  correctCount?: number;
  answeredCount?: number;
  selected: number[] | null;
  answerMode?: OpenAnswerType;
  response?: PlayerResponseValue;
  photoVote?: PhotoVoteView | null;
  correct?: number[];
  referenceText?: string;
  referencePhoto?: string | null;
}

export interface GameStateView {
  sessionId: string | null;
  revision: number;
  phase: GamePhase;
  serverTime: number;
  serverReceivedAt?: number;
  deadline: number | null;
  pausedAt: number | null;
  players: string[];
  player: PlayerProfile | null;
  canControl?: boolean;
  playerPhotos?: Array<string | null>;
  playerMascots?: Array<string | null>;
  preparing?: PreparingView;
  round?: RoundView;
  playerVote?: PlayerVoteView;
  roulette?: RouletteView;
  finalBet?: FinalBetView;
  leaderboard?: LeaderboardView;
  finalLeaderboard?: LeaderboardView;
  results?: FinalResultEntry[];
  hasPhotoAnswers?: boolean;
}

export interface PhotoAnswerArchiveItem {
  questionId: string;
  playerId: string;
  playerName: string;
  question: string;
}

export interface GameChangeEvent {
  revision: number;
  urgent: boolean;
  active?: false;
}
