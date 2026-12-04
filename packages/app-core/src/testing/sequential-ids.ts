import type { IdGenerator } from '../shared/id-generator.js';

/** UUID v7-shaped ids whose time part is a counter: deterministic and sorted in creation order. */
export class SequentialIds implements IdGenerator {
  #counter = 0;

  next(): string {
    this.#counter += 1;
    const time = this.#counter.toString(16).padStart(12, '0');
    return `${time.slice(0, 8)}-${time.slice(8)}-7000-8000-000000000000`;
  }
}
