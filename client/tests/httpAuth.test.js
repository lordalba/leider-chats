import { describe, it, expect, vi } from "vitest";
import { installAuthInterceptor } from "../src/auth/httpAuth";
import { apiErrorMessage } from "../src/api/AuthService";

const NETWORK = "Can't reach the server. Check your connection and try again.";

function setup() {
  const use = vi.fn(() => 7);
  const axiosInstance = { interceptors: { response: { use } } };
  const onExpired = vi.fn();
  const id = installAuthInterceptor(axiosInstance, onExpired);
  return { onExpired, id, reject: use.mock.calls[0][1], ok: use.mock.calls[0][0] };
}

const err = (status, auth, url = "http://x/api/personal/get") => ({
  response: status ? { status } : undefined,
  config: { url, headers: auth ? { Authorization: auth } : {} },
});

describe("installAuthInterceptor", () => {
  it("returns the interceptor id and passes successes through", () => {
    const { id, ok } = setup();
    expect(id).toBe(7);
    expect(ok("r")).toBe("r");
  });

  it("calls onExpired for a 401 with a usable bearer token, and re-rejects", async () => {
    const { onExpired, reject } = setup();
    const e = err(401, "Bearer a.b.c");
    await expect(reject(e)).rejects.toBe(e);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["401 on /api/auth/login", err(401, "Bearer a.b.c", "http://x/api/auth/login")],
    ["401 with Bearer null", err(401, "Bearer null")],
    ["401 with no Authorization", err(401, null)],
    ["403", err(403, "Bearer a.b.c")],
    ["network error", err(null, "Bearer a.b.c")],
  ])("does not call onExpired for %s, and re-rejects", async (_n, e) => {
    const { onExpired, reject } = setup();
    await expect(reject(e)).rejects.toBe(e);
    expect(onExpired).not.toHaveBeenCalled();
  });
});

describe("apiErrorMessage", () => {
  it("maps a fetch TypeError to the network copy", () => {
    expect(apiErrorMessage(new TypeError("Failed to fetch"))).toBe(NETWORK);
  });
  it("maps an axios error without a response to the network copy", () => {
    expect(apiErrorMessage({ isAxiosError: true, message: "Network Error" })).toBe(NETWORK);
  });
  it("returns the server message", () => {
    expect(
      apiErrorMessage({ response: { data: { message: "That username is already taken." } } })
    ).toBe("That username is already taken.");
  });
  it("returns error.message for errors thrown by AuthService", () => {
    expect(apiErrorMessage(new Error("Invalid credentials"))).toBe("Invalid credentials");
  });
});
