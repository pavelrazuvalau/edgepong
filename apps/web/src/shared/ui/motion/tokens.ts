/** Motion tokens (spec §5). The CSS custom properties in tokens.css mirror these values. */
export const MOTION = {
  /** Press feedback, toggles (ms). */
  instant: 120,
  /** Digit pop, chip appear (ms). */
  quick: 250,
  /** Serve ball, sheets, change of ends, list reorder (ms; the spec range is 350-450). */
  move: 400,
  /** Upper bound of one scene beat (ms). */
  beatMax: 900,
  easeOut: [0.2, 0.8, 0.2, 1],
  easeInOut: [0.65, 0, 0.35, 1],
} as const;
