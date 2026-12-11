import type { CoreLogger } from '@edgepong/app-core';

const ignore = (): void => undefined;

/** A `CoreLogger` that drops every line: the client's diagnostics are to take the core's log (OP-6, OP-7). */
export const noopLogger: CoreLogger = { debug: ignore, info: ignore, warn: ignore, error: ignore };
