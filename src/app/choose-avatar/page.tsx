import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GLASS_PANEL, PageShell } from "@/components/PageShell";
import { safeNextPath } from "@/lib/safeNextPath";
import { getAvatar } from "@/server/services/avatarService";
import { getSignedInUser } from "@/server/session";
import { ChooseAvatarForm } from "./ChooseAvatarForm";

export const metadata: Metadata = {
  title: "Choose your mascot — WhereOnEarth",
};

type PageProps = {
  searchParams: Promise<{ next?: string }>;
};

// Every sign-in passes through here (D-037): players who haven't picked a picture yet choose a mascot or upload
// their own; everyone else goes straight on to `next`.
async function ChooseAvatar({ searchParams }: PageProps) {
  const [{ next }, user] = await Promise.all([searchParams, getSignedInUser()]);
  if (!user) redirect("/sign-in");
  const goTo = safeNextPath(next);
  if (await getAvatar(user.id)) redirect(goTo);
  return <ChooseAvatarForm next={goTo} />;
}

// /choose-avatar?next=…
export default function ChooseAvatarPage({ searchParams }: PageProps) {
  return (
    <PageShell>
      {/* Wide but short screens (phones, shown sideways): a narrower, tighter card so it fits the height. */}
      <div className="grid flex-1 place-items-center pb-8 short-wide:pb-0">
        <section className={`flex w-full max-w-md flex-col gap-6 p-6 sm:p-8 ${GLASS_PANEL} short-wide:max-w-sm short-wide:gap-3 short-wide:p-4`}>
          <div className="flex flex-col gap-2 text-center short-wide:gap-1">
            <h1 className="text-3xl font-bold short-wide:text-2xl">Choose your mascot</h1>
            <p className="text-white/70 short-wide:text-sm">It&apos;s your picture on the map and in your profile. Or upload your own.</p>
          </div>
          {/* Reads the session and ?next (per-request data), so it sits inside Suspense. */}
          <Suspense fallback={<p className="text-center text-white/70">Loading…</p>}>
            <ChooseAvatar searchParams={searchParams} />
          </Suspense>
        </section>
      </div>
    </PageShell>
  );
}
