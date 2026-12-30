/** RFC 4122 v4 identifier; works in browser and Node. */
export const newId = (): string => globalThis.crypto.randomUUID()
