import {
  scoringPresets,
  type GamesToWin,
  type MatchRules,
  type PointsPerGame,
} from '@edgepong/domain/scoring';

/** What the settings step decides (spec §7.4 step 2): the rules the match is played by, and whether it is rated. */
export type Settings = { rules: MatchRules; rated: boolean };

/** "Game to 11" is the current-rules preset; 21 points is the legacy preset hidden behind it. */
const PRESET_OF: Readonly<Record<PointsPerGame, 'ittf-11' | 'legacy-21'>> = {
  11: 'ittf-11',
  21: 'legacy-21',
};

/** The rules of the chosen format and game length, taken from the domain's preset registry (never built here). */
export function presetRules(gamesToWin: GamesToWin, pointsPerGame: PointsPerGame): MatchRules {
  const preset = scoringPresets.get(PRESET_OF[pointsPerGame]);
  // Both ids are registered by the domain; a miss is a programming error, not a user's.
  if (!preset.ok) throw new Error(`start-match: no scoring preset ${PRESET_OF[pointsPerGame]}`);
  return preset.value.rules(gamesToWin);
}
