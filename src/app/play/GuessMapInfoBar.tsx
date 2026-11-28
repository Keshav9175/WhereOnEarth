import "flag-icons/css/flag-icons.min.css";
import { Globe } from "lucide-react";
import type { GameMap } from "@/lib/maps/catalog";

// The strip under the guess map: which mode and which map you're playing ("Singleplayer · World").
// It sits BELOW the map, never on top of it, so Google's logo and credits in the map's bottom corner stay
// visible (Google's terms require that). Hidden on phones, where the map is small (see globals.css).
export function GuessMapInfoBar({ mode, map }: { mode: string; map: GameMap }) {
  return (
    <div className="guess-map-info hidden h-10 shrink-0 items-center gap-2 border-t border-white/10 bg-slate-950/85 px-3 text-sm font-semibold text-white sm:flex">
      <span className="truncate">{mode}</span>
      <span className="flex min-w-0 items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-xs text-white/85">
        {map.countryCode ? (
          <span aria-hidden="true" className={`fi fi-${map.countryCode.toLowerCase()} shrink-0 rounded-[2px]`} />
        ) : (
          <Globe aria-hidden="true" className="size-3.5 shrink-0" />
        )}
        <span className="truncate">{map.name}</span>
      </span>
    </div>
  );
}
