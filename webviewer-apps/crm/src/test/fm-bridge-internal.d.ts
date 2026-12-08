// Typings for the vitest alias onto @adk/fmdapi's unexported fm-bridge module.
declare module "@adk/fmdapi/internal/fm-bridge" {
  export const FM_FETCH_PROXY_PATH: string;
  export const buildChannelRuntimeScript: (fileName: string) => string;
  export const buildNoChannelRuntimeScript: () => string;
  export const buildNoChannelWarning: () => string;
}
