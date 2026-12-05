declare module 'coolprop-node/coolprop/coolprop.js' {
  const createCoolPropModule: (opts?: Record<string, unknown>) => Promise<unknown>;
  export default createCoolPropModule;
}

declare module '/wasm/coolprop.js' {
  const createCoolPropModule: (opts?: Record<string, unknown>) => Promise<unknown>;
  export default createCoolPropModule;
}
