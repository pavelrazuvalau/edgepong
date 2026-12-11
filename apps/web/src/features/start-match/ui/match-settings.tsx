import type { PlayerView } from '@edgepong/contracts';
import type { Side } from '@edgepong/domain';
import type { GamesToWin, MatchRules, PointsPerGame } from '@edgepong/domain/scoring';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../shared/i18n';
import { Button, SegmentedControl, Switch } from '../../../shared/ui';
import { presetRules, type Settings } from '../model/settings';
import { GameToField } from './game-to-field';
import { PlayersRow } from './players-row';

export type MatchSettingsProps = {
  players: { A: PlayerView; B: PlayerView };
  /** The league's default rules: the format and game length shown first. */
  defaults: MatchRules;
  onScoreLive: (settings: Settings) => void;
  onEnterResult: (settings: Settings) => void;
  /** A tap on a player: back to the opponent picker for that side. */
  onChangePlayer: (side: Side) => void;
};

const FORMATS = ['1', '2', '3', '4'] as const;

/**
 * The settings step of a new match (spec §7.4 step 2): the two players (a tap changes one), the format — "1 game",
 * Bo3, Bo5, Bo7 — whether it counts for rating, and "Game to" with the legacy 21-point preset behind it. The rules
 * sent are the domain preset's, never built here. Layout (§4.5): one column, the actions at the bottom; phone
 * landscape two columns, the actions right; tablet and up a centred column.
 */
export function MatchSettings({
  players,
  defaults,
  onScoreLive,
  onEnterResult,
  onChangePlayer,
}: MatchSettingsProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [gamesToWin, setGamesToWin] = useState<GamesToWin>(defaults.gamesToWin);
  const [points, setPoints] = useState<PointsPerGame>(defaults.pointsPerGame);
  const [rated, setRated] = useState(true);
  const settings = (): Settings => ({ rules: presetRules(gamesToWin, points), rated });

  return (
    <section
      aria-labelledby={titleId}
      className="font-text text-ink min-w-0 short:grid short:max-w-[720px] short:grid-cols-2 short:gap-x-8 short:py-4 mx-auto flex min-h-full w-full max-w-[480px] flex-col gap-6 px-4 py-6"
    >
      <h2 id={titleId} className="sr-only">
        {t('newMatch.settings.title')}
      </h2>
      <div className="flex min-w-0 flex-col gap-5">
        <PlayersRow players={players} onChangePlayer={onChangePlayer} />
        <div className="flex flex-col gap-2">
          <span aria-hidden="true" className="text-body font-semibold">
            {t('newMatch.settings.format')}
          </span>
          <SegmentedControl
            label={t('newMatch.settings.format')}
            options={FORMATS.map((value) => ({ value, label: t(`newMatch.format.${value}`) }))}
            value={String(gamesToWin) as (typeof FORMATS)[number]}
            onChange={(value) => setGamesToWin(Number(value) as GamesToWin)}
          />
        </div>
        <Switch label={t('newMatch.settings.rated')} checked={rated} onChange={setRated} />
        <GameToField value={points} onChange={setPoints} />
      </div>
      <div className="short:mt-0 short:justify-center mt-auto flex min-w-0 flex-col gap-2">
        <Button variant="primary" onClick={() => onScoreLive(settings())}>
          {t('newMatch.settings.scoreLive')}
        </Button>
        <Button variant="secondary" onClick={() => onEnterResult(settings())}>
          {t('newMatch.settings.enterResult')}
        </Button>
      </div>
    </section>
  );
}
