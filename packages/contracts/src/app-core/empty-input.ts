import { z } from 'zod';

/** The input of a use case that takes none (`profile.get`, `players.list`, `leagues.list`): `{}` and nothing else. */
export const EmptyInput = z.strictObject({});
export type EmptyInput = z.infer<typeof EmptyInput>;
