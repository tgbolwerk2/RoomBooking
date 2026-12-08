import {
  buildChannelRuntimeScript,
  buildNoChannelRuntimeScript,
} from "@adk/fmdapi/internal/fm-bridge";

/** The file name the mocked dev server reports it is calling scripts in. */
export const MOCK_FILE_NAME = "CRM";

declare global {
  interface Window {
    FileMaker?: {
      PerformScript: (script: string, parameter?: string) => void;
      PerformScriptAsync: (
        script: string,
        options?: { scriptParam?: string }
      ) => Promise<string>;
      PerformScriptWithOption: (
        script: string,
        parameter?: string,
        option?: string
      ) => void;
    };
  }
}

const evaluate = (source: string) => {
  // Same effect as the <script> tag fmBridge() prepends to index.html.
  // oxlint-disable-next-line no-new-func -- deliberately running the dev server's own runtime script
  new Function(source)();
};

/**
 * Installs the page-side bridge exactly as the Vite plugin injects it when
 * FileMaker Pro has the file open: `window.FileMaker.PerformScriptAsync` posts
 * to the dev server proxy and resolves with the script result.
 */
export const installFileMakerBridge = (fileName: string = MOCK_FILE_NAME) => {
  delete window.FileMaker;
  evaluate(buildChannelRuntimeScript(fileName));
};

/**
 * Installs the bridge the plugin injects when it found no open file: every
 * entry point exists and `PerformScriptAsync` rejects with the explanation.
 */
export const installOfflineFileMakerBridge = () => {
  delete window.FileMaker;
  evaluate(buildNoChannelRuntimeScript());
};

export const uninstallFileMakerBridge = () => {
  delete window.FileMaker;
};
