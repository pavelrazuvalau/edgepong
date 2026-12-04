// Spec files may use host globals (e.g. a fixed `Date` in an assertion message).
export const used = [window, document, indexedDB, navigator, crypto, Date.now(), Math.random()];
