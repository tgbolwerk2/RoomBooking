import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { freezeScenarioClock } from "@/test/clock";
import { seedCrm } from "@/test/crm-scenario";
import { renderApp } from "@/test/render-app";

freezeScenarioClock();

describe("app navigation", () => {
  it("opens on the dashboard", async () => {
    seedCrm();
    await renderApp();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Dashboard",
      })
    ).toBeInTheDocument();
  });

  it("moves between pages without touching the page URL", async () => {
    seedCrm();
    const { router } = await renderApp();
    const before = window.location.href;
    // Pages are visited one after another, as a person would.
    /* oxlint-disable no-await-in-loop */
    for (const [link, heading] of [
      ["Contacts", "Contacts"],
      ["Companies", "Companies"],
      ["Pipeline", "Pipeline"],
      ["Activities", "Activities"],
    ]) {
      await userEvent.click(await screen.findByRole("link", { name: link }));
      expect(
        await screen.findByRole("heading", { level: 1, name: heading })
      ).toBeInTheDocument();
    }
    /* oxlint-enable no-await-in-loop */
    expect(router.state.location.pathname).toBe("/activities");
    expect(window.location.href).toBe(before);
  });

  it("shows a not-found page for an unknown route", async () => {
    seedCrm();
    await renderApp({ to: "/nowhere" as "/" });
    expect(await screen.findByText("Page not found")).toBeInTheDocument();
  });
});
