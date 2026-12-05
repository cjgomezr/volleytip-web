import { describe, expect, it } from "vitest";

import {
  followReplyDraft,
  needsConfirmationToReplace,
  startReplyDraft,
} from "./reply-draft";

describe("respuesta: borrador", () => {
  const draft = startReplyDraft("a", undefined);

  it("empieza uno nuevo cuando la respuesta quedó guardada", () => {
    expect(followReplyDraft(draft, { status: "unsent", nextKey: "b" })).toEqual(
      { fieldsKey: "b", submissionKey: "b" },
    );
  });

  it("conserva los campos y la llave tras un rechazo", () => {
    const rejected = {
      status: "invalid",
      values: {},
      fieldErrors: {},
      formError: null,
    } as const;

    expect(followReplyDraft(draft, rejected)).toBe(draft);
  });

  it("tras una llave ya usada cambia la llave y no los campos", () => {
    expect(
      followReplyDraft(draft, {
        status: "invalid",
        values: {},
        fieldErrors: {},
        formError: "stale",
        nextKey: "c",
      }),
    ).toEqual({ fieldsKey: "a", submissionKey: "c" });
  });

  it("pide confirmar solo si ya hay texto", () => {
    expect(needsConfirmationToReplace("  \n ")).toBe(false);
    expect(needsConfirmationToReplace("Hola")).toBe(true);
  });
});
