import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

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

const TEST_DOMAIN = "prueba-respuestas.test";
const PERMISSION_DENIED = /permission denied|row-level security/i;

describeIntegration("message_replies: RLS", () => {
  let database: Database;
  let admin: Session;
  let adminId: string;
  let staff: Session;
  let buyer: Session;

  async function signIn(role: "admin" | "staff" | "buyer"): Promise<string> {
    return (await createTestUser(database, { role })).id;
  }

  async function seedMessage(status = "new"): Promise<string> {
    const rows = await database<{ id: string }[]>`
      insert into public.messages
        (reason, name, email, body, locale, privacy_version, status)
      values ('order', 'Prueba', ${`${randomUUID()}@${TEST_DOMAIN}`}, 'Hola',
        'es', '2026-11', ${status})
      returning id`;
    return takeOnlyRow(rows, "messages").id;
  }

  function create(
    session: Session,
    messageId: string,
    key: string = randomUUID(),
  ): Promise<{ id: string; is_new: boolean }> {
    return runAs(database, session, async (transaction) => {
      const rows = await transaction<
        { reply: { id: string; is_new: boolean } }[]
      >`
        select public.create_message_reply(
          ${messageId}, ${key}, 'Re: x', 'Cuerpo') as reply`;
      return takeOnlyRow(rows, "create_message_reply").reply;
    });
  }

  function settle(replyId: string, status: string): Promise<unknown> {
    return runAs(
      database,
      admin,
      (transaction) => transaction`
        select public.settle_message_reply(${replyId}, ${status})`,
    );
  }

  async function seedEmail(replyId: string): Promise<string> {
    const rows = await database<{ id: string }[]>`
      insert into public.email_log
        (idempotency_key, template, to_email, locale)
      values (${`message-reply:${replyId}`}, 'reply',
        ${`${randomUUID()}@${TEST_DOMAIN}`}, 'es')
      returning id`;
    return takeOnlyRow(rows, "email_log").id;
  }

  function updateEmail(emailId: string, status: string): Promise<unknown> {
    const sent = status === "sent";
    return runAs(
      database,
      { kind: "service" },
      (transaction) => transaction`
        update public.email_log
        set status = ${status},
          provider_id = ${sent ? randomUUID() : null},
          sent_at = ${sent ? new Date() : null},
          last_error = ${["queued", "failed"].includes(status) ? "sin respuesta" : null}
        where id = ${emailId}`,
    );
  }

  async function readState(replyId: string): Promise<Record<string, unknown>> {
    return takeOnlyRow(
      await database<Record<string, unknown>[]>`
        select r.status as reply, r.error, m.status as message, m.answered_by
        from public.message_replies r
        join public.messages m on m.id = r.message_id
        where r.id = ${replyId}`,
      "message_replies",
    );
  }

  beforeAll(async () => {
    database = connectToLocalDatabase();
    adminId = await signIn("admin");
    admin = { kind: "signedIn", userId: adminId };
    staff = { kind: "signedIn", userId: await signIn("staff") };
    buyer = { kind: "signedIn", userId: await signIn("buyer") };
  });

  afterEach(async () => {
    // Las respuestas se van con su mensaje.
    await database`
      delete from public.messages where email like ${`%@${TEST_DOMAIN}`}`;
    await database`
      delete from public.email_log where to_email like ${`%@${TEST_DOMAIN}`}`;
  });

  afterAll(async () => {
    await deleteTestUsers(database);
    await database.end();
  });

  it("tiene RLS activado", async () => {
    const [table] = await database<{ has_rls: boolean }[]>`
      select relrowsecurity as has_rls from pg_class
      where oid = 'public.message_replies'::regclass`;

    expect(table?.has_rls).toBe(true);
  });

  it("un admin la escribe y la lee, con su autoría", async () => {
    const reply = await create(admin, await seedMessage());

    const rows = await runAs(
      database,
      admin,
      (transaction) => transaction`
        select author_id, direction from public.message_replies
        where id = ${reply.id}`,
    );

    expect(rows).toEqual([{ author_id: adminId, direction: "outbound" }]);
  });

  it("un visitante no la lee ni la escribe", async () => {
    const anonymous: Session = { kind: "anonymous" };

    await expect(
      runAs(
        database,
        anonymous,
        (transaction) => transaction`select id from public.message_replies`,
      ),
    ).rejects.toThrow(PERMISSION_DENIED);
    await expect(create(anonymous, await seedMessage())).rejects.toThrow(
      PERMISSION_DENIED,
    );
  });

  it.each(["staff", "buyer"] as const)(
    "un %s no la lee ni la escribe",
    async (role) => {
      const session = role === "staff" ? staff : buyer;
      const messageId = await seedMessage();
      const reply = await create(admin, messageId);
      const run = (
        work: (transaction: Transaction) => Promise<unknown>,
      ): Promise<unknown> => runAs(database, session, work);

      await expect(
        run(
          (transaction) => transaction`select id from public.message_replies`,
        ),
      ).resolves.toHaveLength(0);
      await expect(create(session, messageId)).rejects.toThrow(/solo un admin/);
      await expect(
        run(
          (transaction) => transaction`
            update public.message_replies set status = 'sent'
            where id = ${reply.id} returning id`,
        ),
      ).resolves.toHaveLength(0);
    },
  );

  it("ni un admin cambia lo escrito ni borra", async () => {
    const reply = await create(admin, await seedMessage());

    for (const work of [
      (transaction: Transaction) => transaction`
        update public.message_replies set body = 'otro'
        where id = ${reply.id}`,
      (transaction: Transaction) => transaction`
        delete from public.message_replies where id = ${reply.id}`,
    ]) {
      await expect(runAs(database, admin, work)).rejects.toThrow(
        PERMISSION_DENIED,
      );
    }
  });

  it("la misma llave deja una sola respuesta", async () => {
    const messageId = await seedMessage();
    const key = randomUUID();

    const first = await create(admin, messageId, key);
    const second = await create(admin, messageId, key);

    expect(second).toMatchObject({ id: first.id, is_new: false });
  });

  it("un archivado no admite respuestas", async () => {
    await expect(create(admin, await seedMessage("archived"))).rejects.toThrow(
      /message_replies_archived_check/,
    );
  });

  it("al salir pasa el mensaje a respondido por quien escribió", async () => {
    const reply = await create(admin, await seedMessage());

    await settle(reply.id, "sent");

    expect(await readState(reply.id)).toMatchObject({
      reply: "sent",
      message: "answered",
      answered_by: adminId,
    });
  });

  it("si no sale, el mensaje sigue nuevo", async () => {
    const reply = await create(admin, await seedMessage());

    await settle(reply.id, "unsent");

    expect(await readState(reply.id)).toMatchObject({
      reply: "unsent",
      message: "new",
    });
  });

  it("un reintento que sale marca la respuesta y el mensaje", async () => {
    const reply = await create(admin, await seedMessage());
    const emailId = await seedEmail(reply.id);

    await updateEmail(emailId, "queued");
    expect(await readState(reply.id)).toMatchObject({
      reply: "unsent",
      error: "sin respuesta",
      message: "new",
    });

    await updateEmail(emailId, "sent");
    expect(await readState(reply.id)).toMatchObject({
      reply: "sent",
      error: null,
      message: "answered",
    });
  });

  it("un rebote devuelve el mensaje a nuevo", async () => {
    const reply = await create(admin, await seedMessage());
    const emailId = await seedEmail(reply.id);
    await updateEmail(emailId, "sent");

    await updateEmail(emailId, "bounced");
    // El panel anotando tarde que salió no deshace el rebote.
    await settle(reply.id, "sent");

    expect(await readState(reply.id)).toMatchObject({
      reply: "bounced",
      message: "new",
      answered_by: null,
    });
  });

  function reopen(replyId: string): Promise<unknown> {
    return database`
      update public.messages set status = 'new'
      where id = (
        select message_id from public.message_replies where id = ${replyId})`;
  }

  it("la llave de otro mensaje se rechaza", async () => {
    const key = randomUUID();
    await create(admin, await seedMessage(), key);

    await expect(create(admin, await seedMessage(), key)).rejects.toThrow(
      /message_replies_foreign_key_check/,
    );
  });

  it("un fallo que llega después de aceptado devuelve el mensaje a nuevo", async () => {
    const reply = await create(admin, await seedMessage());
    const emailId = await seedEmail(reply.id);
    await updateEmail(emailId, "sent");

    await updateEmail(emailId, "failed");

    expect(await readState(reply.id)).toMatchObject({
      reply: "unsent",
      message: "new",
    });
  });

  it.each(["delivered", "complained"])(
    "el aviso %s no vuelve a responder un mensaje reabierto",
    async (status) => {
      const reply = await create(admin, await seedMessage());
      const emailId = await seedEmail(reply.id);
      await updateEmail(emailId, "sent");
      await reopen(reply.id);

      await updateEmail(emailId, status);
      await settle(reply.id, "sent");

      expect(await readState(reply.id)).toMatchObject({
        reply: "sent",
        message: "new",
      });
    },
  );

  it("un envío que agota sus intentos queda no enviado con su error", async () => {
    const reply = await create(admin, await seedMessage());
    const emailId = await seedEmail(reply.id);
    await updateEmail(emailId, "queued");

    await updateEmail(emailId, "failed");

    expect(await readState(reply.id)).toMatchObject({
      reply: "unsent",
      error: "sin respuesta",
      message: "new",
    });
  });

  it("un rebote también saca de archivado el mensaje", async () => {
    const reply = await create(admin, await seedMessage());
    const emailId = await seedEmail(reply.id);
    await updateEmail(emailId, "sent");
    await database`
      update public.messages set status = 'archived'
      where id = (
        select message_id from public.message_replies where id = ${reply.id})`;

    await updateEmail(emailId, "bounced");

    expect(await readState(reply.id)).toMatchObject({ message: "new" });
  });

  it("dos admins responden y quedan las dos con su autoría", async () => {
    const messageId = await seedMessage();
    const otherId = await signIn("admin");

    await create(admin, messageId);
    await create({ kind: "signedIn", userId: otherId }, messageId);

    const rows = await database<{ author_id: string }[]>`
      select author_id from public.message_replies
      where message_id = ${messageId}`;
    expect(rows.map(({ author_id }) => author_id).sort()).toEqual(
      [adminId, otherId].sort(),
    );
  });
});
