import Image from "next/image";
import worldMap from "../../../public/Vibrant Cartoon World Map Ocean Background.png";

// Behind the party screens: the colourful world map, darkened so white text stays readable, plus two soft
// glows in the site's colours. The frosted-glass panels blur this — on a flat colour, glass just looks grey.
// `fixed`: it stays still while the panel scrolls (on rotated phones, inside the app's landscape canvas).
export function PartyBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <Image
        src={worldMap}
        alt=""
        fill
        sizes="100vw"
        placeholder="blur"
        loading="eager"
        className="scale-110 object-cover opacity-75"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#011c47]/75 via-[#01275e]/45 to-[#011c47]/85" />
      <div className="absolute -top-40 -left-32 size-[34rem] rounded-full bg-sky-400/25 blur-3xl" />
      <div className="absolute -right-32 -bottom-48 size-[36rem] rounded-full bg-amber-400/[0.18] blur-3xl" />
    </div>
  );
}
