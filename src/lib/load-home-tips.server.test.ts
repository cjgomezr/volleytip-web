import { afterEach, describe, expect, it, vi } from "vitest";

import { HOME_TIPS_TIMEOUT_MS, loadHomeTips } from "./load-home-tips.server";

vi.mock("./tips.server", () => ({ readTipsOverview: vi.fn() }));
const { readTipsOverview } = await import("./tips.server");
const readTipsOverviewMock = vi.mocked(readTipsOverview);

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("home: lectura de tips", () => {
  it("no da tips cuando la base no responde a tiempo", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    readTipsOverviewMock.mockReturnValue(new Promise(() => undefined));

    const pending = loadHomeTips("es");
    await vi.advanceTimersByTimeAsync(HOME_TIPS_TIMEOUT_MS);

    await expect(pending).resolves.toBeNull();
  });
});
