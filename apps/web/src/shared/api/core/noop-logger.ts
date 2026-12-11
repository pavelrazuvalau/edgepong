import type { CoreLogger } from '@edgepong/app-core';

const ignore = (): void => undefined;

/** A `CoreLogger` that drops every line: the client's diagnostics take the core's log in Phase 6. */
export const noopLogger: CoreLogger = { debug: ignore, info: ignore, warn: ignore, error: ignore };
