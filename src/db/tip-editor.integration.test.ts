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
import { createTipRows, daysFromNow, type TipRows } from "~/testing/tip-rows";

// La base detrás del editor de un tip (#154): `save_tip`, el destacado y la
// dirección fija.

const SLUG_PREFIX = "prueba-editor-tips";
const CLOCK_MARGIN_MS = 5_000;

interface StoredTip {
  readonly slug: string;
  readonly status: string;
  readonly published_at: Date | null;
  readonly first_published_at: Date | null;
  readonly duration_seconds: number | null;
  readonly is_featured: boolean;
}

interface Saved {
  readonly before: Record<string, unknown>;
  readonly after: Record<string, unknown>;
}

interface Changes {
  readonly slug?: string;
  readonly publishedAt?: Date | null;
  readonly translations?: readonly Record<string, string | string[]>[];
  readonly removed?: readonly string[];
  readonly isPublish?: boolean;
  readonly video?: Record<string, string | number | null> | null;
}

describeIntegration("editor de tips en la base local", () => {
  let database: Database;
  let tips: TipRows;
  let admin: Session;
  let buyer: Session;

  async function read(id: string): Promise<StoredTip> {
    return takeOnlyRow(
      await database<StoredTip[]>`
        select slug, status, published_at, first_published_at,
          duration_seconds, is_featured
        from public.tips where id = ${id}
      `,
      "tips",
    );
  }

  function save(
    tip: { readonly id: string; readonly slug: string },
    changes: Changes = {},
    session: Session = admin,
  ): Promise<Saved> {
    const {
      slug = tip.slug,
      publishedAt = null,
      translations = [{ locale: "es", title: "Saque flotado", keys: [] }],
      removed = [],
      isPublish = false,
      video = null,
    } = changes;
    return runAs(database, session, async (transaction) => {
      const rows = await transaction<{ saved: Saved }[]>`
        select public.save_tip(
          ${tip.id}, ${slug}, 'serve', 'basic', null, null,
          ${publishedAt}, ${transaction.json([...translations])},
          ${[...removed]}::text[], ${isPublish},
          ${video === null ? null : transaction.json(video)}
        ) as saved
      `;
      return takeOnlyRow(rows, "save_tip").saved;
    });
  }

  function seedDraft(): ReturnType<TipRows["insert"]> {
    return tips.insert({ status: "draft", publishedAt: null });
  }

  function retire(id: string): Promise<unknown> {
    return database`update public.tips set status = 'retired' where id = ${id}`;
  }

  async function isPublic(id: string): Promise<boolean> {
    const rows = await runAs(
      database,
      { kind: "anonymous" },
      (transaction) =>
        transaction`select id from public.public_tips where id = ${id}`,
    );
    return rows.length === 1;
  }

  function feature(id: string): Promise<string | null> {
    return runAs(database, admin, async (transaction) => {
      const rows = await transaction<{ previous: string | null }[]>`
        select public.set_featured_tip(${id}) as previous
      `;
      return takeOnlyRow(rows, "set_featured_tip").previous;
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

  it("publicar sin fecha publica ahora y se ve en la lectura pública", async () => {
    const tip = await seedDraft();
    const startedAt = Date.now();

    const saved = await save(tip, { isPublish: true });

    const stored = await read(tip.id);
    expect(stored.status).toBe("published");
    expect(stored.published_at?.getTime()).toBeGreaterThanOrEqual(
      startedAt - CLOCK_MARGIN_MS,
    );
    expect(saved.before).toMatchObject({ state: "draft", published_at: null });
    expect(saved.after).toMatchObject({ state: "published" });
    expect(await isPublic(tip.id)).toBe(true);
  });

  it("con fecha futura queda programado y fuera de la lectura pública", async () => {
    const tip = await seedDraft();

    const saved = await save(tip, {
      isPublish: true,
      publishedAt: daysFromNow(3),
    });

    expect(saved.after).toMatchObject({ state: "scheduled" });
    expect(await isPublic(tip.id)).toBe(false);
  });

  it("con fecha pasada queda publicado con esa fecha", async () => {
    const tip = await seedDraft();
    const publishedAt = daysFromNow(-10);

    await save(tip, { isPublish: true, publishedAt });

    expect((await read(tip.id)).published_at).toEqual(publishedAt);
    expect(await isPublic(tip.id)).toBe(true);
  });

  it("guardar un publicado sin fecha conserva la que tenía", async () => {
    const publishedAt = daysFromNow(-2);
    const tip = await tips.insert({ publishedAt });

    await save(tip);

    expect((await read(tip.id)).published_at).toEqual(publishedAt);
  });

  it("escribe y quita traducciones en la misma operación", async () => {
    const tip = await tips.insert({
      status: "draft",
      publishedAt: null,
      translations: { es: { title: "Uno" }, en: { title: "One" } },
    });
    const spanish = {
      title: "Dos",
      achievement: "Llega",
      keys: ["a", "b"],
      common_error: "c",
      practice: "p",
    };

    const saved = await save(tip, {
      translations: [{ locale: "es", ...spanish }],
      removed: ["en"],
    });

    expect(saved.after.translations).toEqual({ es: spanish });
    expect(Object.keys(saved.before.translations as object).sort()).toEqual([
      "en",
      "es",
    ]);
  });

  it("al publicar guarda los datos del video verificado", async () => {
    const tip = await seedDraft();

    await save(tip, {
      isPublish: true,
      video: {
        bunny_video_id: tip.bunnyVideoId,
        orientation: "horizontal",
        duration_seconds: 99,
        thumbnail_url: "https://miniaturas.prueba.volleytip.test/dos.jpg",
      },
    });

    expect((await read(tip.id)).duration_seconds).toBe(99);
  });

  it("no publica si el tip ya tiene otro video que el verificado", async () => {
    const tip = await seedDraft();

    await expect(
      save(tip, {
        isPublish: true,
        video: {
          bunny_video_id: randomUUID(),
          orientation: "vertical",
          duration_seconds: 1,
          thumbnail_url: "https://miniaturas.prueba.volleytip.test/dos.jpg",
        },
      }),
    ).rejects.toThrow("tips_video_changed_check");
  });

  it("un publicado no se queda sin título en español", async () => {
    const tip = await tips.insert();

    await expect(
      save(tip, { translations: [], removed: ["es"] }),
    ).rejects.toThrow("tips_published_spanish_check");
  });

  it("la dirección cambia mientras no se haya publicado", async () => {
    const tip = await seedDraft();

    await save(tip, { slug: `${tip.slug}-nueva` });

    expect((await read(tip.id)).slug).toBe(`${tip.slug}-nueva`);
  });

  it("después de publicar la dirección queda fija, también si se retira", async () => {
    const tip = await seedDraft();
    await save(tip, { isPublish: true });
    await retire(tip.id);

    await expect(save(tip, { slug: `${tip.slug}-nueva` })).rejects.toThrow(
      "tips_slug_locked_check",
    );
  });

  it("un programado que se retira antes de salir no fija su dirección", async () => {
    const tip = await seedDraft();
    await save(tip, { isPublish: true, publishedAt: daysFromNow(3) });
    await retire(tip.id);

    await save(tip, { slug: `${tip.slug}-nueva` });

    expect((await read(tip.id)).first_published_at).toBeNull();
  });

  it("una dirección de otro tip se rechaza", async () => {
    const other = await seedDraft();
    const tip = await seedDraft();

    await expect(save(tip, { slug: other.slug })).rejects.toThrow(
      "tips_slug_key",
    );
  });

  it("solo un admin guarda", async () => {
    const tip = await seedDraft();

    await expect(save(tip, {}, buyer)).rejects.toThrow("solo un admin");
  });

  it("un tip que no existe responde que no existe", async () => {
    await expect(
      save({ id: randomUUID(), slug: "no-existe" }),
    ).rejects.toMatchObject({ code: "P0002" });
  });

  it("destacar devuelve el que lo era y deja uno solo", async () => {
    const first = await tips.insert();
    const second = await tips.insert();
    await feature(first.id);

    expect(await feature(second.id)).toBe(first.id);
    expect(await feature(second.id)).toBe(second.id);
    expect((await read(first.id)).is_featured).toBe(false);
  });
});
