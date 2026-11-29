import { sqliteTable } from 'drizzle-orm/sqlite-core';
import type { ARepository } from '../ports/a.repository.js';
import { createA } from '../application/create-a.command.js';
import { db } from '../../../platform/database/index.js';
export const table = sqliteTable;
export const repo = { createA, db } as unknown as ARepository;
