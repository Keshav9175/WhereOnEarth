import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GLASS_PANEL, PageShell } from "@/components/PageShell";
import { safeNextPath } from "@/lib/safeNextPath";
import { USERNAME_RULES } from "@/lib/username";
import { auth } from "@/server/auth";
import { getAvatar } from "@/server/services/avatarService";
import { ChooseUsernameForm } from "./ChooseUsernameForm";

export const metadata: Metadata = {
  title: "Choose your username and mascot — WhereOnEarth",
};

type PageProps = {
  searchParams: Promise<{ next?: string }>;
};

// Turns "Keshav Divate" (from Google) into a valid starting suggestion: "keshav_divate".
function suggestFrom(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, USERNAME_RULES.max);
  return cleaned.length >= USERNAME_RULES.min ? cleaned : "";
}

async function ChooseUsername({ searchParams }: PageProps) {
  const [{ next }, session] = await Promise.all([
    searchParams,
    auth.api.getSession({ headers: await headers() }),
  ]);
  if (!session) redirect("/sign-in");

  const goTo = safeNextPath(next);
  const current = session.user.displayUsername ?? session.user.username ?? null;
  const currentAvatar = await getAvatar(session.user.id);
  return <ChooseUsernameForm suggestion={current ?? suggestFrom(session.user.name)} currentAvatar={currentAvatar} next={goTo} />;
}

// /choose-username?next=… — new Google players (and anyone without one yet) pick a unique username and their
// mascot (or their own picture) on the same screen. (Email players chose their username when signing up, so
// they get the mascot on its own: /choose-avatar.)
export default function ChooseUsernamePage({ searchParams }: PageProps) {
  return (
    <PageShell>
      {/* Wide but short screens (phones, shown sideways): a wider card with the name and the mascots side by side. */}
      <div className="grid flex-1 place-items-center pb-8 short-wide:pb-0">
        <section className={`flex w-full max-w-md flex-col gap-6 p-6 sm:p-8 ${GLASS_PANEL} short-wide:max-w-3xl short-wide:gap-3 short-wide:p-4`}>
          <div className="flex flex-col gap-2 text-center short-wide:gap-1">
            <h1 className="text-3xl font-bold short-wide:text-2xl">Choose your username and mascot</h1>
            <p className="text-white/70 short-wide:text-sm">This is how other players see you: your name, and your picture on the map.</p>
          </div>
          {/* Reads the session and ?next (per-request data), so it sits inside Suspense. */}
          <Suspense fallback={<p className="text-center text-white/70">Loading…</p>}>
            <ChooseUsername searchParams={searchParams} />
          </Suspense>
        </section>
      </div>
    </PageShell>
  );
}
