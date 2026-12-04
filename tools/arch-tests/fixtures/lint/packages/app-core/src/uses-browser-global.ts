// Every host global, clock, timer and random source the app core must not touch (spec 4a §3).
export const used = [
  window,
  document,
  indexedDB,
  navigator,
  localStorage,
  sessionStorage,
  crypto,
  Date.now(),
  Math.random(),
  performance,
  setTimeout,
  setInterval,
  clearTimeout,
  clearInterval,
  queueMicrotask,
];
