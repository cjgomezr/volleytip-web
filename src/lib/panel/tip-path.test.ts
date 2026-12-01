import { describe, expect, it } from "vitest";

import { isTipPath } from "./tip-path";

const ID = "11111111-1111-4111-8111-111111111111";

describe("direcciones de los tips del panel", () => {
  it.each([
    "/admin/tips",
    "/admin/tips/nuevo",
    `/admin/tips/${ID}`,
    "/en/admin/tips",
    `/en/admin/tips/${ID}`,
    `/admin/tips/${ID}/clasificar`,
    `/en/admin/tips/${ID}/classify`,
    `/admin/tips/${ID}/publicar-desde-lista`,
    `/en/admin/tips/${ID}/publish-from-list`,
  ])("%s es de los tips", (pathname) => {
    expect(isTipPath(pathname)).toBe(true);
  });

  it.each(["/admin", "/admin/preguntas", "/admin/tipsy", "/tips"])(
    "%s no es de los tips",
    (pathname) => {
      expect(isTipPath(pathname)).toBe(false);
    },
  );
});
