import { describe, expect, it } from "vitest";

import { isReplyTemplatePath } from "./reply-template-path";

const ID = "11111111-1111-4111-8111-111111111111";

describe("plantillas de respuesta: direcciones", () => {
  it.each([
    "/admin/plantillas",
    "/admin/plantillas/",
    "/admin/plantillas/nueva",
    `/admin/plantillas/${ID}`,
    `/admin/plantillas/${ID}/activar`,
    "/en/admin/reply-templates",
    `/en/admin/reply-templates/${ID}/move`,
  ])("%s es de las plantillas", (pathname) => {
    expect(isReplyTemplatePath(pathname)).toBe(true);
  });

  it.each([
    "/admin",
    "/admin/preguntas",
    `/admin/mensajes/${ID}`,
    `/admin/plantillas/${ID}/otra/cosa`,
  ])("%s no es de las plantillas", (pathname) => {
    expect(isReplyTemplatePath(pathname)).toBe(false);
  });
});
