import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { seedCrm } from "@/test/crm-scenario";
import { renderApp } from "@/test/render-app";

// FileMaker runs these through Perform JavaScript in Web Viewer, from the CRM
// Menus menu set's ⌘K and ⌘B items. See src/lib/native-commands.ts.
const send = (command: string) => act(() => window.adkCommand(command));

const PLACEHOLDER = "Search people, companies, deals and pages…";

const renderDashboard = async () => {
  seedCrm();
  const view = await renderApp();
  await screen.findByRole("heading", {
    level: 1,
    name: "Dashboard",
  });
  return view;
};

describe("window.adkCommand", () => {
  it("palette.open opens the command palette and focuses its search box", async () => {
    await renderDashboard();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    send("palette.open");
    const input = await screen.findByPlaceholderText(PLACEHOLDER);
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("palette.open keeps an open palette open and focuses it again", async () => {
    await renderDashboard();
    send("palette.open");
    const input = await screen.findByPlaceholderText(PLACEHOLDER);
    await userEvent.type(input, "ada");
    await waitFor(() => expect(input).toHaveFocus());
    act(() => input.blur());
    expect(input).not.toHaveFocus();
    send("palette.open");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(input).toHaveValue("ada");
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("sidebar.toggle hides and shows the sidebar", async () => {
    const { container } = await renderDashboard();
    const sidebar = () => container.querySelector('[data-slot="sidebar"]');
    expect(sidebar()).toHaveAttribute("data-state", "expanded");
    send("sidebar.toggle");
    await waitFor(() =>
      expect(sidebar()).toHaveAttribute("data-state", "collapsed")
    );
    send("sidebar.toggle");
    await waitFor(() =>
      expect(sidebar()).toHaveAttribute("data-state", "expanded")
    );
  });

  it("ignores a command it does not know, with a warning in development", async () => {
    await renderDashboard();
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    expect(() => send("palette.explode")).not.toThrow();
    expect(warn).toHaveBeenCalledWith(
      'adkCommand: unknown command "palette.explode"'
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the in-browser ⌘K shortcut", async () => {
    await renderDashboard();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});
