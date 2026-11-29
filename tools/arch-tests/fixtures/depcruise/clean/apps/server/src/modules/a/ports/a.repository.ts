import type { AId } from '../domain/a.js';
export interface ARepository { find(id: AId): Promise<AId | null> }
