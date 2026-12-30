/** For the middle of a sentence: “Function” becomes “function”, while “XOR rule” and “BPMN” stay as they are. */
export const lower = (s: string): string => s.replace(/^\p{Lu}(?=\p{Ll})/u, c => c.toLowerCase())
