// Every host global, clock, timer and random source the IndexedDB store must not touch; indexedDB is allowed.
export const used = [
  indexedDB,
  window,
  document,
  navigator,
  localStorage,
  sessionStorage,
  crypto,
  Date.now(),
  Math.random(),
  setTimeout,
  setInterval,
  setImmediate,
  performance,
  clearTimeout,
  clearInterval,
  queueMicrotask,
];
