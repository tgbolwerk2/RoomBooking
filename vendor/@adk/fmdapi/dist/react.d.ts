import { type WebViewerCommand, type WebViewerCommandName } from "./commands.js";
export declare const useWebViewerCommand: <K extends WebViewerCommandName>(name: K, fn: WebViewerCommand<K>) => void;
