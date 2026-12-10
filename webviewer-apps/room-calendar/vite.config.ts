import path from "node:path";

import { fmBridge } from "@adk/fmdapi/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const currentDirectory = import.meta.dirname;

export default defineConfig({
  plugins: [
    fmBridge({ fileName: "RoomBooking" }),
    react(),
    tailwindcss(),
    viteSingleFile(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(currentDirectory, "./src"),
    },
  },
  server: {
    port: 5175,
  },
});
