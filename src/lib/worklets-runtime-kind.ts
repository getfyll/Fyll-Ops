// Reanimated 4 / Worklets: mark this as the main React Native runtime before the library loads.
// Worklets reads globalThis.__RUNTIME_KIND before its own module sets it (the import is evaluated
// lazily), so on web it wrongly took the native path and crashed with
// "createSerializableObject should never be called in JSWorklets". 1 = RuntimeKind.ReactNative.
const g = globalThis as { __RUNTIME_KIND?: number };
if (g.__RUNTIME_KIND === undefined) g.__RUNTIME_KIND = 1;
export {};
