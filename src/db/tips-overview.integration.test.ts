import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { readLatestTip, readTipsOverview } from "~/lib/tips.server";
import { connectToLocalDatabase, type Database } from "~/testing/database";
import { describeIntegration } from "~/testing/describe-integration";
import { createTipRows, daysFromNow, type TipRows } from "~/testing/tip-rows";

const PREFIX = "prueba-tips-resumen";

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

describeIntegration("home: fundamentos (base)", () => {
  // La base puede traer otros tips: se compara lo que cambia.
  it("cuenta los publicados; los programados, retirados y borradores no", async () => {
    await tips.insert({ fundamental: "block" });
    await tips.insert({ fundamental: "block" });
    const { counts: before } = await readTipsOverview("es");

    await tips.insert({ fundamental: "block", publishedAt: daysFromNow(2) });
    await tips.insert({ fundamental: "block", status: "retired" });
    await tips.insert({
      fundamental: "block",
      status: "draft",
      publishedAt: null,
    });
    const { counts: after } = await readTipsOverview("es");

    expect(before.block).toBeGreaterThanOrEqual(2);
    expect(after.block).toBe(before.block);
  });

  it("ni un programado ni un retirado salen como último video", async () => {
    const published = await tips.insert({ publishedAt: daysFromNow(-0.01) });
    const scheduled = await tips.insert({
      isFeatured: true,
      publishedAt: daysFromNow(2),
    });
    const retired = await tips.insert({
      status: "retired",
      publishedAt: daysFromNow(-0.001),
    });

    const { latest } = await readTipsOverview("es");

    expect(latest?.slug).not.toBe(scheduled.slug);
    expect(latest?.slug).not.toBe(retired.slug);
    expect([published.slug, (await readLatestTip("es"))?.slug]).toContain(
      latest?.slug,
    );
  });

  it("da como último el mismo que el listado: el destacado antes que el reciente", async () => {
    const featured = await tips.insert({
      isFeatured: true,
      publishedAt: daysFromNow(-30),
    });
    await tips.insert({ publishedAt: daysFromNow(-0.001) });

    const { latest } = await readTipsOverview("es");
    const listed = await readLatestTip("es");

    expect(latest?.id).toBe(listed?.id);
    expect(latest?.slug).toBe(featured.slug);
  });
});
