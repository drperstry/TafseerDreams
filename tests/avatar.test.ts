import { describe, expect, it } from "vitest";
import { avatarPath, AVATAR_SIZE } from "../mobile/src/lib/avatarPath";

describe("avatarPath", () => {
  it("puts the file under the user's folder (required by storage RLS)", () => {
    expect(avatarPath("abc-123", 42)).toBe("abc-123/avatar-42.jpg");
    expect(avatarPath("abc-123").split("/")[0]).toBe("abc-123");
  });
  it("resizes to 256px", () => expect(AVATAR_SIZE).toBe(256));
});
