import React from "react";
import { initWebViewerCommands, registerWebViewerCommand, } from "./commands.js";
const ReactHooks = React;
export const useWebViewerCommand = (name, fn) => {
    const latestFn = ReactHooks.useRef(fn);
    latestFn.current = fn;
    ReactHooks.useEffect(() => {
        initWebViewerCommands();
        return registerWebViewerCommand(name, ((...args) => latestFn.current(...args)));
    }, [name]);
};
