/** Id port: a new lower-case UUID v7 on every call. Tests use `SequentialIds`. */
export interface IdGenerator {
  next(): string;
}
