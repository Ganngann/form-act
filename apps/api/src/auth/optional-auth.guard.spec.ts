import { OptionalAuthGuard } from "./optional-auth.guard";

describe("OptionalAuthGuard", () => {
  let guard: OptionalAuthGuard;

  beforeEach(() => {
    guard = new OptionalAuthGuard();
  });

  it("should be defined", () => {
    expect(guard).toBeDefined();
  });

  describe("handleRequest", () => {
    it("should return user if present", () => {
      const user = { userId: "1" };
      expect(guard.handleRequest(null, user, null, null, null)).toEqual(user);
    });

    it("should return null if user is not present", () => {
      expect(guard.handleRequest(null, null, null, null, null)).toBeNull();
    });
  });
});
