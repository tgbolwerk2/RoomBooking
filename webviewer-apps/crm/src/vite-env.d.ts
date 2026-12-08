/// <reference types="vite/client" />

interface Window {
  /** FileMaker's way in: see src/lib/native-commands.ts. */
  adkCommand: (command: string) => void;
}
