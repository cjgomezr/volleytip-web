import { describe, expect, it } from "vitest";

import type { ReplyOutcome } from "~/lib/admin/message-replies";

import {
  followFileField,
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

describe("adjuntos: el campo de archivos", () => {
  const field = {
    key: 0,
    areLost: false,
    isUnsent: false,
    outcome: undefined,
  };
  const rejected = (
    formError: "storage" | "tooLarge" | "stale",
  ): ReplyOutcome => ({
    status: "invalid",
    values: {},
    fieldErrors: {},
    formError,
  });

  it.each(["storage", "tooLarge"] as const)(
    "se vacía con el rechazo %s, también la segunda vez",
    (formError) => {
      const next = { isUnsent: false, sentFiles: 1 };
      const first = followFileField(field, {
        ...next,
        outcome: rejected(formError),
      });
      const second = followFileField(first, {
        ...next,
        outcome: rejected(formError),
      });

      expect([first.key, second.key]).toEqual([1, 2]);
    },
  );

  it("se conserva con los demás rechazos", () => {
    const next = followFileField(field, {
      isUnsent: false,
      sentFiles: 1,
      outcome: rejected("stale"),
    });

    expect(next.key).toBe(0);
  });

  it("se vacía y lo dice si el envío no llegó con archivos", () => {
    const next = followFileField(field, {
      isUnsent: true,
      sentFiles: 2,
      outcome: undefined,
    });

    expect(next).toMatchObject({ key: 1, areLost: true });
  });

  it("sin archivos, un envío que no llegó no dice nada", () => {
    const next = followFileField(field, {
      isUnsent: true,
      sentFiles: 0,
      outcome: undefined,
    });

    expect(next).toMatchObject({ key: 0, areLost: false });
  });
});
