"use client";

import { useRouter } from "next/navigation";
import { Fragment, type ReactNode } from "react";

// With Cache Components, Next.js doesn't throw a page away when you leave it: it hides it (React <Activity>)
// and shows the SAME page again, state and all, when you come back. For a game that's wrong: clicking
// "1 vs 1" or "Singleplayer" on the home page again must start a new game, not show the last result.
// `bfcacheId` changes on every fresh visit (a link or router.push) and stays the same for the browser's
// Back / Forward buttons, so this starts the page over on each visit but still restores it on Back / Forward.
// (node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md)
export function FreshEachVisit({ children }: { children: ReactNode }) {
  const { bfcacheId } = useRouter();
  return <Fragment key={bfcacheId}>{children}</Fragment>;
}
