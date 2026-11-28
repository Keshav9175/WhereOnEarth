import { redirect } from "next/navigation";
import { MAX_SCORE } from "@/lib/game/scoring";
import { ROUNDS_PER_GAME } from "@/server/models/Game";
import { getPlayerStats, listGamesForUser } from "@/server/services/playerService";
import { getSignedInUser } from "@/server/session";
import { SignOutButton } from "@/components/SignOutButton";
import { PlayerPicture } from "@/components/avatar/PlayerPicture";
import { getAvatar } from "@/server/services/avatarService";
import { EditProfileButton } from "./EditProfileButton";
import { GameHistoryTable } from "./GameHistoryTable";

const HISTORY_LIMIT = 20;

const MEMBER_SINCE_FORMAT = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

// Server component: reads the session, so wrap it in <Suspense>. Guests are sent to sign in —
// this check runs on the server, so the page can't be opened by hiding a button.
export async function PlayerProfile() {
  const user = await getSignedInUser();
  if (!user) {
    redirect("/sign-in");
  }

  // The queries are independent, so run them at the same time.
  const [stats, games, avatar] = await Promise.all([
    getPlayerStats(user.id),
    listGamesForUser(user.id, HISTORY_LIMIT),
    getAvatar(user.id),
  ]);

  const tiles = [
    { label: "Games completed", value: stats.gamesCompleted },
    { label: "Best score", value: stats.bestScore },
    { label: "Average score", value: stats.averageScore },
    { label: "Total points", value: stats.totalScore },
  ];
  const displayName = user.username ?? user.name;

  return (
    <>
      <div className="flex flex-wrap items-center gap-4">
        <PlayerPicture avatar={avatar} name={displayName} className="size-16 text-3xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="truncate text-3xl font-bold">{displayName}</h1>
          <p className="text-white/70">Playing since {MEMBER_SINCE_FORMAT.format(user.createdAt)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <EditProfileButton avatar={avatar} username={user.username} />
          <SignOutButton
            showLabel
            className="shrink-0 px-4 py-2 text-sm font-semibold text-white/85 ring-1 ring-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-300"
          />
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="flex flex-col gap-1 rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
            <dt className="text-xs font-semibold tracking-wider text-white/60 uppercase">{tile.label}</dt>
            <dd className="text-2xl font-bold text-amber-300 tabular-nums">{tile.value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>

      {/* Takes the room left in the panel; the list scrolls inside its own box (tablet and up). */}
      <section className="flex min-h-0 flex-1 flex-col gap-3" aria-labelledby="history-heading">
        <h2 id="history-heading" className="text-xl font-bold">
          Recent games
        </h2>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl ring-1 ring-white/10 md:min-h-40" tabIndex={0} aria-label="Recent games list">
          <GameHistoryTable games={games} maxGameScore={MAX_SCORE * ROUNDS_PER_GAME} />
        </div>
      </section>
    </>
  );
}
