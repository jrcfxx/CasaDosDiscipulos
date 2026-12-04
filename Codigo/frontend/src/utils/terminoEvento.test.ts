import { describe, expect, it } from "vitest";
import { terminoSugerido } from "./terminoEvento";

describe("terminoSugerido", () => {
  it("sem término ainda: mesmo dia, 2 horas depois", () => {
    expect(terminoSugerido("2026-12-20T19:00", "", "")).toBe("2026-12-20T21:00");
  });

  it("mudar o início para outro dia leva o término junto, mantendo a duração", () => {
    expect(terminoSugerido("2027-01-10T09:00", "2026-12-04T18:30", "2026-12-04T20:00")).toBe("2027-01-10T10:30");
  });

  it("término antigo antes do início: volta para 2 horas", () => {
    expect(terminoSugerido("2026-12-20T10:00", "2026-12-04T18:00", "2026-12-01T08:00")).toBe("2026-12-20T12:00");
  });

  it("não passa para o dia seguinte", () => {
    expect(terminoSugerido("2026-12-31T23:00", "", "")).toBe("2026-12-31T23:59");
  });

  it("início incompleto não mexe no término", () => {
    expect(terminoSugerido("", "2026-12-04T18:00", "2026-12-04T20:00")).toBe("2026-12-04T20:00");
  });

  it("vira o mês e o ano certo", () => {
    expect(terminoSugerido("2026-02-28T20:00", "", "")).toBe("2026-02-28T22:00");
  });
});
