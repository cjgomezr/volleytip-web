import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { loadTipDetail, type TipDetail } from "~/lib/tip-detail.server";
import { connectToLocalDatabase, type Database } from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import {
  createTipRows,
  daysFromNow,
  type SeededTip,
  type TipRows,
  type TipSeed,
} from "~/testing/tip-rows";

const PREFIX = "prueba-tips-detalle";

// Otros archivos siembran tips en la misma base. Ninguno siembra publicados de
// colocación: así el orden y el conteo dependen solo de los de este archivo. El
// de bloqueo solo hace de "otro fundamento".
const FUNDAMENTAL = "setting";
const OTHER_FUNDAMENTAL = "block";

let database: Database;
let tips: TipRows;

beforeAll(() => {
  database = connectToLocalDatabase();
  tips = createTipRows(database, PREFIX);
});

afterEach(() => tips.removeAll());

afterAll(async () => {
  await database.end();
});

function seed(daysAgo: number, rest: TipSeed = {}): Promise<SeededTip> {
  return tips.insert({
    fundamental: FUNDAMENTAL,
    publishedAt: daysFromNow(-daysAgo),
    ...rest,
  });
}

/** Del más antiguo al más reciente, que es el orden del recorrido. */
async function seedSeries(count: number): Promise<SeededTip[]> {
  const seeded: SeededTip[] = [];
  for (let daysAgo = count; daysAgo >= 1; daysAgo -= 1) {
    seeded.push(await seed(daysAgo));
  }
  return seeded;
}

async function load(tip: SeededTip | undefined): Promise<TipDetail> {
  if (tip === undefined) throw new Error("La prueba no sembró ese tip.");
  const detail = await loadTipDetail("es", tip.slug);
  if (detail === null) throw new Error(`No se leyó el tip "${tip.slug}".`);
  return detail;
}

function relatedSlugs({ related }: TipDetail): string[] {
  return related.map(({ slug }) => slug);
}

describeIntegration("tip: lectura", () => {
  it("trae todos los campos de un publicado", async () => {
    const tip = await seed(1, {
      translations: {
        es: {
          title: "Colocación de espaldas",
          achievement: "El balón sale parejo",
          keys: ["Frente a la zona cuatro"],
          commonError: "Arquear antes de tiempo",
          practice: "Veinte pases seguidos",
        },
      },
    });

    await expect(loadTipDetail("es", tip.slug)).resolves.toMatchObject({
      slug: tip.slug,
      bunnyVideoId: tip.bunnyVideoId,
      orientation: "vertical",
      durationSeconds: 42,
      fundamental: FUNDAMENTAL,
      level: "basic",
      promo: "social",
      text: {
        title: "Colocación de espaldas",
        achievement: "El balón sale parejo",
        keys: ["Frente a la zona cuatro"],
        commonError: "Arquear antes de tiempo",
        practice: "Veinte pases seguidos",
      },
    });
  });

  it.each<[string, TipSeed]>([
    ["un borrador", { status: "draft" }],
    ["un retirado", { status: "retired" }],
    ["un programado", { publishedAt: daysFromNow(2) }],
  ])("%s no se lee", async (_what, overrides) => {
    const tip = await seed(1, overrides);

    await expect(loadTipDetail("es", tip.slug)).resolves.toBeNull();
  });

  it.each([
    ["app", "app"],
    ["social", "social"],
    [null, "social"],
  ] as const)(
    "con la promoción %s configurada el tip ofrece %s",
    async (promo, offered) => {
      const tip = await seed(1, { promo });

      await expect(load(tip)).resolves.toMatchObject({ promo: offered });
    },
  );

  it("una dirección sin tip no se lee", async () => {
    await expect(loadTipDetail("es", `${PREFIX}-nada`)).resolves.toBeNull();
  });
});

describeIntegration("tip: anterior y siguiente", () => {
  it("AC-025: recorre el fundamento por fecha de publicación y cuenta 'Tip 3 de N'", async () => {
    // Sembrados en desorden: manda la fecha, no la inserción.
    const fourth = await seed(2);
    const first = await seed(5);
    const third = await seed(3);
    const second = await seed(4);

    const detail = await load(third);

    expect(detail).toMatchObject({
      position: 3,
      total: 4,
      previousSlug: second.slug,
      nextSlug: fourth.slug,
    });
    await expect(load(first)).resolves.toMatchObject({ position: 1 });
  });

  it("AC-025: el primero no tiene anterior y el último no tiene siguiente", async () => {
    const [first, , last] = await seedSeries(3);

    await expect(load(first)).resolves.toMatchObject({ previousSlug: null });
    await expect(load(last)).resolves.toMatchObject({
      nextSlug: null,
      position: 3,
    });
  });

  it("no cruza a otro fundamento ni cuenta lo que no es público", async () => {
    const first = await seed(9);
    await seed(8, { fundamental: OTHER_FUNDAMENTAL });
    await seed(7, { status: "draft" });
    await seed(6, { status: "retired" });
    const second = await seed(5);
    await seed(0, { publishedAt: daysFromNow(3) });

    await expect(load(first)).resolves.toMatchObject({
      nextSlug: second.slug,
      total: 2,
    });
    await expect(load(second)).resolves.toMatchObject({
      previousSlug: first.slug,
      nextSlug: null,
      position: 2,
    });
  });

  it("con la misma fecha el recorrido no se salta ni repite ninguno", async () => {
    const publishedAt = daysFromNow(-1);
    for (let number = 0; number < 3; number += 1) {
      await seed(1, { publishedAt });
    }
    const [any] = await database<{ slug: string }[]>`
      select slug from public.tips where slug like ${`${PREFIX}-%`}
      order by id desc limit 1
    `;
    const visited: string[] = [];
    let slug: string | null = any?.slug ?? null;
    while (slug !== null && visited.length < 4) {
      const detail: TipDetail | null = await loadTipDetail("es", slug);
      expect(detail?.previousSlug).toBe(visited.at(-1) ?? null);
      visited.push(slug);
      expect(detail?.position).toBe(visited.length);
      slug = detail?.nextSlug ?? null;
    }

    expect(new Set(visited).size).toBe(3);
  });
});

describeIntegration("tip: sigue con", () => {
  it("trae hasta cinco siguientes, con su número en el recorrido", async () => {
    const seeded = await seedSeries(9);

    const detail = await load(seeded[1]);

    expect(relatedSlugs(detail)).toEqual(
      seeded.slice(2, 7).map(({ slug }) => slug),
    );
    expect(detail.related.map(({ position }) => position)).toEqual([
      3, 4, 5, 6, 7,
    ]);
  });

  it("cerca del final trae solo los que siguen", async () => {
    const seeded = await seedSeries(4);

    const detail = await load(seeded[2]);

    expect(relatedSlugs(detail)).toEqual([seeded[3]?.slug]);
  });

  it("en el último vuelve a los primeros del fundamento", async () => {
    const seeded = await seedSeries(7);

    const detail = await load(seeded[6]);

    expect(relatedSlugs(detail)).toEqual(
      seeded.slice(0, 5).map(({ slug }) => slug),
    );
    expect(detail.related[0]?.position).toBe(1);
  });

  it("con un solo compañero muestra ese, esté antes o después", async () => {
    const [first, last] = await seedSeries(2);

    expect(relatedSlugs(await load(first))).toEqual([last?.slug]);
    expect(relatedSlugs(await load(last))).toEqual([first?.slug]);
  });

  it("sin compañeros no trae ninguno", async () => {
    const [only] = await seedSeries(1);

    await expect(load(only)).resolves.toMatchObject({
      related: [],
      position: 1,
      total: 1,
    });
  });
});

describeIntegration("tip: idioma", () => {
  it("usa el inglés cuando existe y el español de respaldo", async () => {
    const tip = await seed(1, {
      translations: {
        es: { title: "Pase alto", achievement: "Sale limpio" },
        en: { title: "High set" },
      },
    });

    await expect(loadTipDetail("en", tip.slug)).resolves.toMatchObject({
      text: { title: "High set", achievement: "Sale limpio" },
      textLanguages: { title: "en", achievement: "es" },
    });
  });
});
