/** Time port: epoch milliseconds. The environment wires a system clock; tests use `FakeClock`. */
export interface Clock {
  now(): number;
}
