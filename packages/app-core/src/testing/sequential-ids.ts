import type { IdGenerator } from '../shared/id-generator.js';

/**
 * UUID v7-shaped ids whose time part is a counter: deterministic and sorted in creation order. The counter starts
 * after `after` (0: the first id is …0001), so two devices in one test can mint different ids.
 */
export class SequentialIds implements IdGenerator {
  #counter: number;

  constructor(after = 0) {
    this.#counter = after;
  }

  next(): string {
    this.#counter += 1;
    const time = this.#counter.toString(16).padStart(12, '0');
    return `${time.slice(0, 8)}-${time.slice(8)}-7000-8000-000000000000`;
  }
}
