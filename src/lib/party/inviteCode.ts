import { PARTY_CODE_LENGTH } from "./protocol";

// Turns whatever a player types or pastes into the "Party code" box into a code (at most 6 digits):
// "123456", "123 456", "123-456", or a whole invite link like "https://…/party?code=123456".
// (A link's own digits, e.g. a port number like :3000, must not end up in the code.)
export function toPartyCode(text: string): string {
  const fromLink = /[?&]code=(\d{6})(?!\d)/.exec(text);
  if (fromLink) return fromLink[1];
  return text.replace(/\D/g, "").slice(0, PARTY_CODE_LENGTH);
}
