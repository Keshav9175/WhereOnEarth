import { avatarSrc, type AvatarRef } from "@/lib/avatars/mascots";

// A player's round picture: their mascot or uploaded picture — or, before they've chosen one, the first letter
// of their name on the site's blue (as before). Plain <img>: tiny pictures, often data: URLs (D-037).
export function PlayerPicture({ avatar, name, className = "size-12 text-xl" }: { avatar: AvatarRef | null; name: string; className?: string }) {
  if (avatar) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- tiny data:/API images; next/image adds nothing here
      <img
        src={avatarSrc(avatar)}
        alt=""
        aria-hidden="true"
        className={`${className} shrink-0 rounded-full bg-white object-cover ring-2 ring-sky-300/70`}
      />
    );
  }
  const initial = name.trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden="true"
      className={`${className} grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400 to-blue-700 font-bold text-white ring-2 ring-sky-300/70`}
    >
      {initial}
    </span>
  );
}
