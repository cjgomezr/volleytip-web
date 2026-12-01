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
} from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import {
  createTipRows,
  daysFromNow,
  type SeededTip,
  type TipRows,
} from "~/testing/tip-rows";

// La base detrás de clasificar y publicar desde la lista (#156):
// `classify_draft_tip`.

const SLUG_PREFIX = "prueba-clasificar-tips";

interface StoredTip {
  readonly status: string;
  readonly fundamental: string | null;
  readonly level: string | null;
  readonly published_at: Date | null;
  readonly titles: readonly string[];
}

interface Saved {
  readonly before: Record<string, unknown>;
  readonly after: Record<string, unknown>;
}

describeIntegration("clasificar desde la lista en la base local", () => {
  let database: Database;
  let tips: TipRows;
  let admin: Session;
  let buyer: Session;

  async function read(id: string): Promise<StoredTip> {
    return takeOnlyRow(
      await database<StoredTip[]>`
        select status, fundamental, level, published_at,
          array(
            select title from public.tip_translations
            where tip_id = tip.id order by locale
          ) as titles
        from public.tips as tip where id = ${id}
      `,
      "tips",
    );
  }

  function classify(
    tipId: string,
    {
      isPublish = false,
      session = admin,
    }: { isPublish?: boolean; session?: Session } = {},
  ): Promise<Saved | null> {
    return runAs(database, session, async (transaction) => {
      const rows = await transaction<{ saved: Saved | null }[]>`
        select public.classify_draft_tip(
          ${tipId}, ${isPublish}, 'reception', 'advanced'
        ) as saved
      `;
      return takeOnlyRow(rows, "classify_draft_tip").saved;
    });
  }

  function seedDraft(publishedAt: Date | null = null): Promise<SeededTip> {
    return tips.insert({
      status: "draft",
      publishedAt,
      fundamental: null,
      level: null,
      translations: {
        es: { title: "Saque flotado" },
        en: { title: "Float serve" },
      },
    });
  }

  beforeAll(async () => {
    database = connectToLocalDatabase();
    tips = createTipRows(database, SLUG_PREFIX);
    const adminUser = await createTestUser(database, { role: "admin" });
    const buyerUser = await createTestUser(database, { role: "buyer" });
    admin = { kind: "signedIn", userId: adminUser.id };
    buyer = { kind: "signedIn", userId: buyerUser.id };
  });

  afterEach(async () => {
    await tips.removeAll();
  });

  afterAll(async () => {
    await deleteTestUsers(database);
    await database.end();
  });

  it("clasifica solo ese borrador, sin tocar sus textos", async () => {
    const tip = await seedDraft();
    const other = await seedDraft();

    const saved = await classify(tip.id);

    expect(saved?.after).toMatchObject({
      state: "draft",
      fundamental: "reception",
      level: "advanced",
    });
    expect(await read(tip.id)).toMatchObject({
      status: "draft",
      fundamental: "reception",
      level: "advanced",
      titles: ["Float serve", "Saque flotado"],
    });
    expect(await read(other.id)).toMatchObject({
      fundamental: null,
      level: null,
    });
  });

  it("publica con la fecha de ahora", async () => {
    const tip = await seedDraft();

    const saved = await classify(tip.id, { isPublish: true });

    expect(saved?.after).toMatchObject({ state: "published" });
    expect((await read(tip.id)).published_at).not.toBeNull();
  });

  it("programa el borrador que ya tenía una fecha futura", async () => {
    const date = daysFromNow(30);
    const tip = await seedDraft(date);

    const saved = await classify(tip.id, { isPublish: true });

    expect(saved?.after).toMatchObject({ state: "scheduled" });
    expect((await read(tip.id)).published_at).toEqual(date);
  });

  it("no cambia un tip que ya no es borrador", async () => {
    const tip = await tips.insert({ status: "published" });

    expect(await classify(tip.id)).toBeNull();
    expect(await read(tip.id)).toMatchObject({ fundamental: "serve" });
  });

  it("falla con un tip que no existe", async () => {
    await expect(classify(randomUUID())).rejects.toMatchObject({
      code: "P0002",
    });
  });

  it("no la ejecuta quien no es admin", async () => {
    const tip = await seedDraft();

    for (const session of [buyer, { kind: "anonymous" } as const]) {
      await expect(classify(tip.id, { session })).rejects.toMatchObject({
        code: "42501",
      });
    }
  });
});
