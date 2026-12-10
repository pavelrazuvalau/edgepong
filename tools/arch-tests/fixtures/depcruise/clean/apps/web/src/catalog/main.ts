import { createInMemoryStore } from '@edgepong/app-core/in-memory';
import { p } from '../app/providers.js';
import { Board } from '../widgets/scoreboard/index.js';
import { stories } from './registry.js';
export const main = [createInMemoryStore, p, Board, stories];
