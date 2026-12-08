declare const webViewerCommandRegistryBrand: unique symbol;
export interface WebViewerCommandRegistry {
    readonly [webViewerCommandRegistryBrand]?: never;
}
export type AnyWebViewerCommand = (...args: string[]) => unknown;
export type WebViewerCommandHandler<T extends AnyWebViewerCommand = AnyWebViewerCommand> = T;
export type DefineWebViewerCommandRegistry<T extends Record<string, AnyWebViewerCommand>> = T;
export type WebViewerCommandName = {
    [K in keyof WebViewerCommandRegistry & string]: WebViewerCommandRegistry[K] extends AnyWebViewerCommand ? K : never;
}[keyof WebViewerCommandRegistry & string];
export type WebViewerCommand<K extends WebViewerCommandName> = WebViewerCommandRegistry[K] extends AnyWebViewerCommand ? WebViewerCommandRegistry[K] : never;
export interface WebViewerCommandRegistryOptions {
    namespace?: string;
    missingCommand?: "buffer" | "drop" | "warn" | "throw";
    maxBufferedCallsPerCommand?: number;
    allowDirectAssignment?: boolean;
    onError?: (error: unknown, context: {
        name: string;
        phase: "call" | "replay";
    }) => void;
    onWarn?: (message: string, context: {
        name?: string;
    }) => void;
}
export interface WebViewerCommandRegistryHandle {
    namespace: string;
    target: Record<string, AnyWebViewerCommand>;
    clearPendingCalls: (name?: string) => void;
    listRegisteredCommands: () => string[];
    listPendingCommands: () => string[];
}
export declare const initWebViewerCommands: (options?: WebViewerCommandRegistryOptions) => WebViewerCommandRegistryHandle | undefined;
export declare const registerWebViewerCommand: <K extends WebViewerCommandName>(name: K, fn: WebViewerCommand<K>) => (() => void);
export declare const unregisterWebViewerCommand: (name: WebViewerCommandName) => void;
export declare const getWebViewerCommandRegistry: () => WebViewerCommandRegistryHandle | undefined;
export {};
