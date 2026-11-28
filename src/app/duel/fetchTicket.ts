// Every duel needs an account (D-034). The player proves who they are to the duel server with a short-lived
// signed pass from the website (src/lib/party/ticket.ts, GET /api/party/ticket).
// Returns the pass, "signed-out" (401: show Sign in / Create account), or "unavailable" (any other problem).
export async function fetchTicket(): Promise<{ ticket: string } | { ticket: null; problem: "signed-out" | "unavailable" }> {
  try {
    const response = await fetch("/api/party/ticket", { cache: "no-store" });
    if (response.status === 401) return { ticket: null, problem: "signed-out" };
    const ticket = response.ok ? ((await response.json()) as { ticket?: string }).ticket : undefined;
    return ticket ? { ticket } : { ticket: null, problem: "unavailable" };
  } catch {
    return { ticket: null, problem: "unavailable" };
  }
}
