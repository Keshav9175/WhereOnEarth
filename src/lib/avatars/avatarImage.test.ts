import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES, parseAvatarDataUrl, sniffImageType } from "./avatarImage";
import { avatarSrc, isMascotId, MASCOTS, mascotSvg } from "./mascots";

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const toDataUrl = (type: string, bytes: number[] | Buffer) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

describe("uploaded profile pictures", () => {
  it("accepts a small real PNG", () => {
    const parsed = parseAvatarDataUrl(toDataUrl("image/png", PNG_HEADER));
    expect(parsed.ok && parsed.mimeType).toBe("image/png");
  });

  it("recognises JPEG and WebP by their first bytes", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImageType(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBeNull(); // "<svg"
  });

  it("refuses SVG, other types and a file that lies about its type", () => {
    expect(parseAvatarDataUrl(toDataUrl("image/svg+xml", [0x3c, 0x73, 0x76, 0x67])).ok).toBe(false);
    expect(parseAvatarDataUrl("javascript:alert(1)").ok).toBe(false);
    expect(parseAvatarDataUrl(toDataUrl("image/jpeg", PNG_HEADER)).ok).toBe(false);
  });

  it("refuses pictures over the size limit", () => {
    const big = Buffer.alloc(AVATAR_MAX_BYTES + 1);
    Buffer.from(PNG_HEADER).copy(big);
    const parsed = parseAvatarDataUrl(toDataUrl("image/png", big));
    expect(parsed.ok).toBe(false);
  });
});

describe("mascots", () => {
  it("has three mascots, each a self-contained SVG without ids", () => {
    expect(MASCOTS.map((mascot) => mascot.id)).toEqual(["globo", "pinny", "compy"]);
    for (const mascot of MASCOTS) {
      expect(mascot.svg.startsWith("<svg")).toBe(true);
      expect(mascot.svg).not.toContain(" id=");
    }
  });

  it("only accepts known mascot ids", () => {
    expect(isMascotId("pinny")).toBe(true);
    expect(isMascotId("dragon")).toBe(false);
    expect(mascotSvg("compy")).toContain("<svg");
  });

  it("gives an image address for either kind of picture", () => {
    expect(avatarSrc({ kind: "mascot", id: "globo" }).startsWith("data:image/svg+xml")).toBe(true);
    expect(avatarSrc({ kind: "image", url: "/api/avatars/u1?v=2" })).toBe("/api/avatars/u1?v=2");
  });
});
