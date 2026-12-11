/** One flight of the toss ball over the net: the end it leaves and the end it lands on. */
export type Flight = readonly [from: 'left' | 'right', to: 'left' | 'right'];

const other = (end: 'left' | 'right') => (end === 'left' ? 'right' : 'left');

/**
 * The flights of a toss with `bounces` bounces (spec §7.4): the ball starts on the left end and crosses the net
 * once per bounce, so an even count lands on the left and an odd one on the right — the parity `drawToss` draws
 * the count by.
 */
export function tossFlights(bounces: number): Flight[] {
  return Array.from({ length: bounces }, (_, i): Flight => {
    const from = i % 2 === 0 ? 'left' : 'right';
    return [from, other(from)];
  });
}
