export type RecordStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
let resolveStore: (() => RecordStore) | undefined;
export function configureStore(resolve: () => RecordStore) {
  resolveStore = resolve;
}
export const recordStore: RecordStore = {
  getItem: (key) => (resolveStore ? resolveStore() : globalThis.localStorage).getItem(key),
  setItem: (key, value) =>
    (resolveStore ? resolveStore() : globalThis.localStorage).setItem(key, value),
};
export function memoryStore(data: Record<string, string>): RecordStore {
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}
