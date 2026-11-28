// The rules for usernames, shared by the forms (quick feedback) and the server (the real check, D-027).
export const USERNAME_RULES = {
  min: 3,
  max: 20,
  // Letters, numbers, underscore and dot (Better Auth's default allowed characters).
  pattern: /^[a-zA-Z0-9_.]+$/,
} as const;

export const USERNAME_HINT = `${USERNAME_RULES.min}–${USERNAME_RULES.max} characters: letters, numbers, _ or .`;

// Better Auth's error codes → messages for players.
export function usernameErrorMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case "USERNAME_IS_ALREADY_TAKEN":
      return "That username is already taken. Please try another.";
    case "USERNAME_TOO_SHORT":
      return `Usernames need at least ${USERNAME_RULES.min} characters.`;
    case "USERNAME_TOO_LONG":
      return `Usernames can have at most ${USERNAME_RULES.max} characters.`;
    case "INVALID_USERNAME":
      return "Use only letters, numbers, _ or . (no spaces).";
    default:
      return fallback;
  }
}

// The ONLY name other players may see (leaderboard, parties, duels). Built from the unique, validated
// username — never from the account's `name`: for Google sign-ups that holds the person's real full name
// until they pick a username, and any signed-in player can change `name` (and `displayUsername`) to
// anything through Better Auth's update-user endpoint. The typed capitals (displayUsername) are only used
// when they spell the same unique username. No username → no public name (null).
export function publicUsername(user: { username?: string | null; displayUsername?: string | null }): string | null {
  const { username, displayUsername } = user;
  if (!username) return null;
  return displayUsername && displayUsername.toLowerCase() === username ? displayUsername : username;
}

// Where players without a username pick one; afterwards they go on to `next` (see safeNextPath).
export const CHOOSE_USERNAME_URL = "/choose-username";

// Every sign-in passes through the mascot picker (D-037): it only shows when the player has no picture yet,
// otherwise it goes straight on to `next`.
export const afterSignIn = (next: string) => `/choose-avatar?next=${encodeURIComponent(next)}`;
