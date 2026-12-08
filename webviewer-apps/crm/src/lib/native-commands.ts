import { useEffect } from "react";

/**
 * Commands FileMaker sends the app, through `window.adkCommand(command)`.
 *
 * In FileMaker Pro a menu shortcut wins over the web viewer: ⌘K is File >
 * Open Quickly and ⌘B is View > Browse Mode, so the app's own keydown
 * listeners never see them. The file's CRM Menus menu set gives those keys to
 * menu items that run a script, and the script calls
 * `Perform JavaScript in Web Viewer [ "web" ; "adkCommand" ; command ]`.
 * The in-browser listeners stay, for the dev server and browsers.
 *
 * - `palette.open` opens the command palette and focuses its search box, or
 *   refocuses it when the palette is already open.
 * - `sidebar.toggle` shows or hides the sidebar.
 *
 * Anything else is ignored, with a warning in development.
 */
export const NATIVE_COMMANDS = ["palette.open", "sidebar.toggle"] as const;

export type NativeCommand = (typeof NATIVE_COMMANDS)[number];

const handlers = new Map<NativeCommand, () => void>();

const isNativeCommand = (command: string): command is NativeCommand =>
  (NATIVE_COMMANDS as readonly string[]).includes(command);

const warn = (message: string) => {
  if (import.meta.env.DEV) {
    console.warn(message);
  }
};

/** Runs a command FileMaker sent. This is `window.adkCommand`. */
export const runNativeCommand = (command: string): void => {
  if (!isNativeCommand(command)) {
    warn(`adkCommand: unknown command "${command}"`);
    return;
  }
  const handler = handlers.get(command);
  if (!handler) {
    warn(`adkCommand: nothing handles "${command}" on this screen`);
    return;
  }
  handler();
};

/** Makes `window.adkCommand` available to FileMaker. Called once at startup. */
export const installNativeCommands = () => {
  window.adkCommand = runNativeCommand;
};

/** Handles a command while the calling component is mounted. */
export const useNativeCommand = (
  command: NativeCommand,
  handler: () => void
) => {
  useEffect(() => {
    handlers.set(command, handler);
    return () => {
      if (handlers.get(command) === handler) {
        handlers.delete(command);
      }
    };
  }, [command, handler]);
};
