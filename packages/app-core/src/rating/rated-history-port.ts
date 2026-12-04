import { ratedHistory, type RatedHistory, type RatedHistoryPort } from '../matches/index.js';

/**
 * The one way `rating` reads match history (spec 4a §4: `rating` reads it through a port `matches` implements):
 * the rated matches of a league and the watermark they belong to. Nothing else of `matches` is used here.
 */
export const history: RatedHistoryPort = ratedHistory;
export type { RatedHistory };
