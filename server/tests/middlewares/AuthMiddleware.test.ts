import jwt from "jsonwebtoken";
import { authenticate } from "../../src/middlewares/AuthMiddleware";
import { JWT_SECRET } from "../../src/config/jwt";

function run(authorization?: string) {
  const req: any = { headers: authorization ? { authorization } : {} };
  const out: { status: number; body: any } = { status: 0, body: undefined };
  const res: any = {
    status(code: number) {
      out.status = code;
      return this;
    },
    json(payload: unknown) {
      out.body = payload;
      return this;
    },
  };
  const next = jest.fn();
  authenticate(req, res, next);
  return { req, out, next };
}

describe("authenticate", () => {
  it("rejects a missing header with 401", () => {
    const { out, next } = run();
    expect(out.status).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects a malformed token with 401 and no error text", () => {
    const { out, next } = run("Bearer garbage");
    expect(out.status).toBe(401);
    expect(out.body).toEqual({ message: "Invalid or expired token" });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects an expired token with 401", () => {
    const token = jwt.sign({ userId: "x" }, JWT_SECRET, { expiresIn: -10 });
    const { out, next } = run(`Bearer ${token}`);
    expect(out.status).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("accepts a valid token", () => {
    const token = jwt.sign({ userId: "x" }, JWT_SECRET);
    const { req, next } = run(`Bearer ${token}`);
    expect(next).toHaveBeenCalled();
    expect(req.userId).toBe("x");
  });
});
