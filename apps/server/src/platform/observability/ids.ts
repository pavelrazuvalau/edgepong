import { v7 as uuidv7 } from 'uuid';

/** `r_<uuidv7>` — one HTTP request or WS message (docs/07 §1). */
export function newRequestId(): string {
  return `r_${uuidv7()}`;
}

/** `c_<uuidv7>` — one WS connection. */
export function newConnectionId(): string {
  return `c_${uuidv7()}`;
}
