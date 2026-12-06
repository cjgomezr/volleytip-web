import { describe, expect, it, vi } from "vitest";

import type { DueEmail, EmailRetryStore } from "./email-retry-store.server";
import type { EmailTransport, OutgoingEmail } from "./email-transport";
import { retryDueEmails } from "./retry-emails.server";

const ATTACHMENT = {
  filename: "guia.pdf",
  contentType: "application/pdf",
  content: Buffer.from("%PDF-"),
};

const DUE: DueEmail = {
  id: "e1",
  template: "reply",
  to: "ana@prueba.test",
  locale: "es",
  data: { subject: "Re", body: "Hola", attachmentsOf: "r1" },
  attempts: 1,
  generation: 0,
};

async function retry(
  loadAttachments: (replyId: string) => Promise<(typeof ATTACHMENT)[]>,
): Promise<{ sent: OutgoingEmail[]; failures: string[] }> {
  const sent: OutgoingEmail[] = [];
  const failures: string[] = [];
  const store: EmailRetryStore = {
    claimDue: () => Promise.resolve([DUE]),
    markSent: () => Promise.resolve(),
    markFailed: (_record, { error }) => {
      failures.push(error);
      return Promise.resolve();
    },
    purgeTemplateData: () => Promise.resolve(),
  };
  const transport: EmailTransport = {
    deliver: (email) => {
      sent.push(email);
      return Promise.resolve({ ok: true, providerId: "p" });
    },
  };
  await retryDueEmails({
    store,
    transport,
    loadAttachments,
    now: () => new Date("2026-12-06T10:00:00Z"),
    siteOrigin: "https://volleytip.test",
  });
  return { sent, failures };
}

describe("adjuntos: reintento", () => {
  it("vuelve a adjuntar los archivos de la respuesta", async () => {
    const load = vi.fn(() => Promise.resolve([ATTACHMENT]));

    const { sent } = await retry(load);

    expect(load).toHaveBeenCalledExactlyOnceWith("r1");
    expect(sent[0]?.attachments).toEqual([ATTACHMENT]);
  });

  it("si no se pueden leer, el correo no sale sin ellos", async () => {
    const { sent, failures } = await retry(() =>
      Promise.reject(new Error("sin almacenamiento")),
    );

    expect(sent).toHaveLength(0);
    expect(failures[0]).toContain("sin almacenamiento");
  });
});
