import type { AId } from '../domain/a.js';
import type { ARepository } from '../ports/a.repository.js';
import type { ErrorCode } from '@edgepong/contracts';
export const createA = (repo: ARepository, id: AId): Promise<AId | null> => repo.find(id);
export type Failure = ErrorCode;
