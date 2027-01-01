import { describe, expect, it } from "vitest";
import { BODY_MAX, ticketError } from "./support";
import { ANSWER_REASONS, ANSWER_SOURCES, answerTicket, type AnswerSource } from "./report-answer";
import { translate } from "./i18n/t";

describe("reportar una respuesta generada", () => {
  it("siempre arma un caso que soporte acepta, con el motivo y la respuesta", () => {
    for (const s of Object.keys(ANSWER_SOURCES) as AnswerSource[]) for (const [k, label] of ANSWER_REASONS) for (const text of ["No.", "x".repeat(9000)]) {
      const c = answerTicket(s, k, text);
      expect(ticketError(c)).toBeNull();
      expect(c.title).toContain(label);
      expect(c.body).toContain(text.slice(0, 500));
      expect(c.body.length).toBeLessThanOrEqual(BODY_MAX);
    }
  });
  it("los motivos están en inglés", () => {
    for (const [, l] of ANSWER_REASONS) expect(translate("en-US", l)).not.toBe(l);
  });
});
