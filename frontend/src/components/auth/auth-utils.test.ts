import { describe, expect, it } from "vitest";

import { safeNext, validateAuth } from "./auth-utils";

describe("safeNext", () => {
  it("keeps internal paths", () => {
    expect(safeNext("/reading/123?x=1")).toBe("/reading/123?x=1");
  });
  it("rejects external and auth paths", () => {
    expect(safeNext("https://evil.example")).toBe("/dashboard");
    expect(safeNext("//evil.example")).toBe("/dashboard");
    expect(safeNext("/\\evil.example")).toBe("/dashboard");
    expect(safeNext("/login")).toBe("/dashboard");
    expect(safeNext(null, "/x")).toBe("/x");
  });
});

describe("validateAuth", () => {
  it("validates login", () => {
    expect(validateAuth({ email: "a@b.co", password: "x" }, "login")).toEqual({});
    expect(validateAuth({ email: "nope", password: "" }, "login")).toEqual({ email: "Некорректный email", password: "Введите пароль" });
  });
  it("validates register", () => {
    expect(validateAuth({ name: " ", email: "a@b.co", password: "1234567" }, "register")).toEqual({ name: "Введите имя", password: "Минимум 8 символов" });
    expect(validateAuth({ name: "Ann", email: "a@b.co", password: "12345678" }, "register")).toEqual({});
  });
});
