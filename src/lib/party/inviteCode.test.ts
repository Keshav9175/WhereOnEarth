import { describe, expect, it } from "vitest";
import { toPartyCode } from "./inviteCode";

describe("toPartyCode", () => {
  it("keeps a typed code", () => {
    expect(toPartyCode("123456")).toBe("123456");
    expect(toPartyCode("123")).toBe("123");
  });

  it("drops spaces, dashes and letters", () => {
    expect(toPartyCode("123 456")).toBe("123456");
    expect(toPartyCode("123-456")).toBe("123456");
    expect(toPartyCode("abc")).toBe("");
  });

  it("never keeps more than 6 digits", () => {
    expect(toPartyCode("12345678")).toBe("123456");
  });

  it("finds the code in a pasted invite link, ignoring the link's other digits", () => {
    expect(toPartyCode("http://localhost:3000/party?code=206683")).toBe("206683");
    expect(toPartyCode("https://example.com/party?join=1&code=012345")).toBe("012345");
  });

  it("does not take a code that is too long from a link", () => {
    expect(toPartyCode("https://example.com/party?code=1234567")).toBe("123456");
  });
});
