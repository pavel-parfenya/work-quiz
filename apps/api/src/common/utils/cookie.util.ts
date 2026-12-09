const PLAYER_COOKIE_PATTERN = /(?:^|;\s*)quiz_player=([\w-]{43})(?:;|$)/;
const OWNER_COOKIE_PATTERN = /(?:^|;\s*)quiz_question_owner=([\w-]{43})(?:;|$)/;

export function extractPlayerToken(cookieHeader?: string): string | undefined {
  return cookieHeader?.match(PLAYER_COOKIE_PATTERN)?.[1];
}

export function extractOwnerToken(cookieHeader?: string): string | undefined {
  return cookieHeader?.match(OWNER_COOKIE_PATTERN)?.[1];
}
