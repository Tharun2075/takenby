/**
 * Loaded before the app when a test starts it by its own command (NODE_OPTIONS=--import=…). Calls to the router go to the
 * stand-in at LOCAL_ROUTER, and nothing else may leave this computer.
 */
const { LOCAL_ROUTER } = process.env;
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const { hostname } = new URL(input instanceof Request ? input.url : input);
  if (!LOCAL_ROUTER || hostname !== "agentic.tryproduck.com") throw new Error(`a test asked for ${hostname}`);
  return real(LOCAL_ROUTER, init);
};
export {};
