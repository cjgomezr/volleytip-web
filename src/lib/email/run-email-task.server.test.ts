import { afterEach, describe, expect, it, vi } from "vitest";

import { isExemptFromMaintenance } from "~/lib/maintenance-mode.server";
import { action, loader } from "~/routes/email-tasks";
import routes from "~/routes";

import { runEmailTask } from "./run-email-task.server";

const SECRET = "secreto-de-la-tarea-solo-para-pruebas-0123456789";
const URL_OF_TASK = "http://localhost/tareas/correos";
const SUMMARY = { claimed: 2, sent: 1, requeued: 1, failed: 0 };

function post(authorization?: string): Request {
  return new Request(URL_OF_TASK, {
    method: "POST",
    headers:
      authorization === undefined ? {} : { Authorization: authorization },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("tarea de correos: secreto", () => {
  it.each([
    ["sin secreto", undefined],
    ["con uno equivocado", `Bearer ${SECRET}x`],
    ["sin la palabra Bearer", SECRET],
    ["con Bearer vacío", "Bearer "],
  ])("%s responde 401 y no envía nada", async (_case, authorization) => {
    const run = vi.fn(() => Promise.resolve(SUMMARY));

    const response = await runEmailTask(post(authorization), {
      secret: SECRET,
      run,
    });

    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("si el entorno no tiene secreto, responde 401 y lo anota", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn(() => Promise.resolve(SUMMARY));

    const response = await runEmailTask(post(`Bearer ${SECRET}`), {
      secret: null,
      run,
    });

    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledOnce();
  });

  it("con el secreto corre la tarea y devuelve las cuentas", async () => {
    const response = await runEmailTask(post(`Bearer ${SECRET}`), {
      secret: SECRET,
      run: () => Promise.resolve(SUMMARY),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(SUMMARY);
  });

  it("si la tarea falla responde 500 y lo anota", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await runEmailTask(post(`Bearer ${SECRET}`), {
      secret: SECRET,
      run: () => Promise.reject(new Error("sin base")),
    });

    expect(response.status).toBe(500);
    expect(report).toHaveBeenCalledOnce();
  });
});

describe("ruta de la tarea de correos", () => {
  it("está declarada fuera de todo layout", () => {
    expect(routes.map((entry) => entry.path)).toContain("tareas/correos");
  });

  it("sigue respondiendo en modo mantenimiento", () => {
    expect(isExemptFromMaintenance("/tareas/correos")).toBe(true);
  });

  it("responde 405 a un GET", () => {
    const response = loader();

    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("POST");
  });

  it.each(["PUT", "PATCH", "DELETE"])("responde 405 a %s", async (method) => {
    const request = new Request(URL_OF_TASK, { method });

    const response = await action({ request } as Parameters<typeof action>[0]);

    expect(response.status).toBe(405);
  });
});
