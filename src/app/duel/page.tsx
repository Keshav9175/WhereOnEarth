import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FreshEachVisit } from "@/components/FreshEachVisit";
import { DuelApp } from "./DuelApp";

export const metadata: Metadata = {
  title: "Duels — WhereOnEarth",
};

type PageProps = {
  // ?mode=1v1|2v2&ranked=1 (the home page's Ranked / Unranked buttons), ?code=123456 (a friend's invite link)
  searchParams: Promise<{ mode?: string; ranked?: string; code?: string }>;
};

async function DuelFromLink({ searchParams }: PageProps) {
  const { mode, ranked, code } = await searchParams;
  const inviteCode = code && /^\d{6}$/.test(code) ? code : null;
  // The home page is the duel menu (D-034): without a mode or an invite there's nothing to start.
  if (!inviteCode && mode !== "1v1" && mode !== "2v2") redirect("/");
  const duelMode = mode === "2v2" ? "2v2" : "1v1";
  const isRanked = ranked === "1" && !inviteCode;
  // A new address (e.g. "Play unranked" after "Ranked needs an account") = a fresh start. So is every new
  // visit from the home page (FreshEachVisit): it searches again instead of showing the last duel's result.
  return (
    <FreshEachVisit>
      <DuelApp key={`${duelMode}-${isRanked}-${inviteCode}`} mode={duelMode} ranked={isRanked} inviteCode={inviteCode} />
    </FreshEachVisit>
  );
}

// /duel — online duels: 1 vs 1 or 2 vs 2, ranked or unranked, or a friend's private duel by code.
export default function DuelPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="h-dvh" />}>
      <DuelFromLink {...props} />
    </Suspense>
  );
}
