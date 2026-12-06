import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, expect, it } from "vitest";

import {
  connectToLocalDatabase,
  createTestUser,
  deleteTestUsers,
  runAs,
  takeOnlyRow,
  type Database,
  type Session,
  type Transaction,
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import { PDF_BYTES } from "~/testing/attachment-bytes";
import { readLocalSupabaseStatus } from "~/testing/local-supabase-status";

const TEST_DOMAIN = "prueba-adjuntos.test";
const BUCKET = "message-attachments";
const PERMISSION_DENIED = /permission denied|row-level security/i;

describeIntegration("adjuntos: RLS y bucket", () => {
  let database: Database;
  let admin: Session;
  let staff: Session;
  let buyer: Session;

  async function seedMessage(): Promise<string> {
    const rows = await database<{ id: string }[]>`
      insert into public.messages
        (reason, name, email, body, locale, privacy_version)
      values ('order', 'Prueba', ${`${randomUUID()}@${TEST_DOMAIN}`}, 'Hola',
        'es', '2026-11')
      returning id`;
    return takeOnlyRow(rows, "messages").id;
  }

  function attachment(overrides: Record<string, unknown> = {}): object {
    return {
      original_name: "Guía.pdf",
      stored_name: "Guia.pdf",
      content_type: "application/pdf",
      size_bytes: 10,
      path: `prueba/${randomUUID()}.pdf`,
      ...overrides,
    };
  }

  function create(
    session: Session,
    messageId: string,
    attachments: readonly object[],
  ): Promise<{ id: string; attachments: unknown }> {
    return runAs(database, session, async (transaction) => {
      const rows = await transaction<
        { reply: { id: string; attachments: unknown } }[]
      >`
        select public.create_message_reply(
          ${messageId}, ${randomUUID()}, 'Re: x', 'Cuerpo',
          ${transaction.json(attachments as never)}) as reply`;
      return takeOnlyRow(rows, "create_message_reply").reply;
    });
  }

  beforeAll(async () => {
    database = connectToLocalDatabase();
    const signIn = async (
      role: "admin" | "staff" | "buyer",
    ): Promise<Session> => ({
      kind: "signedIn",
      userId: (await createTestUser(database, { role })).id,
    });
    admin = await signIn("admin");
    staff = await signIn("staff");
    buyer = await signIn("buyer");
  });

  afterAll(async () => {
    await database`
      delete from public.messages where email like ${`%@${TEST_DOMAIN}`}`;
    await deleteTestUsers(database);
    await database.end();
  });

  it("guarda la respuesta con sus adjuntos en orden", async () => {
    const reply = await create(admin, await seedMessage(), [
      attachment(),
      attachment({ original_name: "dos.pdf" }),
    ]);

    expect(reply.attachments).toEqual([
      { original_name: "Guía.pdf", size_bytes: 10 },
      { original_name: "dos.pdf", size_bytes: 10 },
    ]);
  });

  it.each([
    ["un tipo que no es", { content_type: "text/html" }],
    ["un archivo vacío", { size_bytes: 0 }],
  ])("con %s no queda ni la respuesta", async (_what, wrong) => {
    const messageId = await seedMessage();

    await expect(
      create(admin, messageId, [attachment(), attachment(wrong)]),
    ).rejects.toThrow(/message_attachments_/);

    await expect(
      database`select id from public.message_replies where message_id = ${messageId}`,
    ).resolves.toHaveLength(0);
  });

  it("un visitante no la lee", async () => {
    await expect(
      runAs(
        database,
        { kind: "anonymous" },
        (transaction) => transaction`select id from public.message_attachments`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
  });

  it("un admin la lee; un staff y un comprador no ven nada ni escriben", async () => {
    const reply = await create(admin, await seedMessage(), [attachment()]);
    const read = (transaction: Transaction): Promise<unknown> => transaction`
      select id from public.message_attachments where reply_id = ${reply.id}`;
    const write = (transaction: Transaction): Promise<unknown> => transaction`
      insert into public.message_attachments
        (reply_id, position, original_name, stored_name, content_type,
          size_bytes, path)
      values (${reply.id}, 2, 'a.pdf', 'a.pdf', 'application/pdf', 1,
        ${randomUUID()})`;

    await expect(runAs(database, admin, read)).resolves.toHaveLength(1);
    for (const session of [staff, buyer]) {
      await expect(runAs(database, session, read)).resolves.toHaveLength(0);
      await expect(runAs(database, session, write)).rejects.toThrow(
        PERMISSION_DENIED,
      );
    }
  });

  it("el bucket es privado y solo un admin sube, lista, firma y borra", async () => {
    const status = readLocalSupabaseStatus();
    const [apiUrl, anonKey, serviceKey] = [
      status.API_URL,
      status.PUBLISHABLE_KEY,
      status.SECRET_KEY,
    ];
    const options = { auth: { persistSession: false } };
    const service = createClient(apiUrl, serviceKey, options);
    const folder = `prueba-${randomUUID()}`;
    const path = `${folder}/guia.pdf`;
    const emails: string[] = [];

    async function signedIn(role: string): Promise<SupabaseClient> {
      const email = `${randomUUID()}@${TEST_DOMAIN}`;
      const password = randomUUID();
      const { data, error } = await service.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error !== null) throw error;
      emails.push(data.user.id);
      await database`
        update public.profiles set role = ${role} where id = ${data.user.id}`;
      const client = createClient(apiUrl, anonKey, options);
      const session = await client.auth.signInWithPassword({ email, password });
      if (session.error !== null) throw session.error;
      return client;
    }
    const upload = (
      client: SupabaseClient,
      name: string,
    ): Promise<{ error: unknown }> =>
      client.storage
        .from(BUCKET)
        .upload(name, PDF_BYTES, { contentType: "application/pdf" });

    try {
      const adminClient = await signedIn("admin");
      expect((await upload(adminClient, path)).error).toBeNull();
      const { data: bucket } = await service.storage.getBucket(BUCKET);
      expect(bucket?.public).toBe(false);
      const signed = await adminClient.storage
        .from(BUCKET)
        .createSignedUrl(path, 60);
      expect((await fetch(signed.data?.signedUrl ?? "")).status).toBe(200);

      const outsiders = [
        createClient(apiUrl, anonKey, options),
        await signedIn("staff"),
        await signedIn("buyer"),
      ];
      for (const client of outsiders) {
        const files = client.storage.from(BUCKET);
        expect((await files.list(folder)).data ?? []).toHaveLength(0);
        expect((await files.download(path)).error).not.toBeNull();
        expect((await files.createSignedUrl(path, 60)).error).not.toBeNull();
        expect(
          (await upload(client, `${folder}/otro.pdf`)).error,
        ).not.toBeNull();
        await files.remove([path]);
      }
      // Guardado como adjunto, tampoco un admin borra su archivo.
      const reply = await create(admin, await seedMessage(), [
        attachment({ path }),
      ]);
      await adminClient.storage.from(BUCKET).remove([path]);
      expect(reply.id).toBeTruthy();
      const left = await service.storage.from(BUCKET).list(folder);
      expect(left.data?.map(({ name }) => name)).toEqual(["guia.pdf"]);
      await database`delete from public.message_replies where id = ${reply.id}`;
      // Sin respuesta que lo use, se puede retirar.
      expect(
        (await adminClient.storage.from(BUCKET).remove([path])).data,
      ).toHaveLength(1);
    } finally {
      await service.storage.from(BUCKET).remove([path]);
      for (const id of emails) await service.auth.admin.deleteUser(id);
    }
  });
});
