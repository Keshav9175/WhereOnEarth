import { describe, expect, it } from "vitest";
import { publicUsername, USERNAME_RULES, usernameErrorMessage } from "./username";

describe("username rules", () => {
  it("allows letters, numbers, underscore and dot", () => {
    expect(USERNAME_RULES.pattern.test("Kiki_6.geo")).toBe(true);
  });

  it("rejects spaces and symbols", () => {
    expect(USERNAME_RULES.pattern.test("kiki 6")).toBe(false);
    expect(USERNAME_RULES.pattern.test("kiki@6")).toBe(false);
  });

  it("shows the username with the capitals the player typed", () => {
    expect(publicUsername({ username: "kiki_6", displayUsername: "Kiki_6" })).toBe("Kiki_6");
  });

  it("never shows a display name that differs from the unique username (no impersonation)", () => {
    expect(publicUsername({ username: "attacker", displayUsername: "Victim" })).toBe("attacker");
  });

  it("has no public name without a username (a Google account's real name is never used)", () => {
    expect(publicUsername({ username: null, displayUsername: "Jane Doe" })).toBeNull();
    expect(publicUsername({})).toBeNull();
  });

  it("explains a taken username in plain words", () => {
    expect(usernameErrorMessage("USERNAME_IS_ALREADY_TAKEN", "x")).toMatch(/already taken/);
    expect(usernameErrorMessage("SOMETHING_ELSE", "fallback")).toBe("fallback");
  });
});
