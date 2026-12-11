import type { MatchRules } from '@edgepong/domain/scoring';
import { useState } from 'react';
import { EnterResultForm } from '../../../features/record-result';
import '../../../shared/i18n';
import { CYRILLIC, LONG, NAMES, newMatchStory, rulesOf } from './new-match-fixtures';
import { Screen } from './new-match-screen';
import type { CatalogItem } from '../../model/types';

/** The form; the outcome Continue sends is shown in `data-outcome`. */
function EnterStory({ names, rules }: { names: typeof NAMES; rules: MatchRules }) {
  const [outcome, setOutcome] = useState('');
  return (
    <Screen data-outcome={outcome}>
      <EnterResultForm
        rules={rules}
        names={names}
        onContinue={(o) => setOutcome(JSON.stringify(o))}
      />
    </Screen>
  );
}

export const item: CatalogItem = {
  title: 'New match: enter result',
  description: 'The form for a result played without the scorer.',
  order: 3,
  stories: [
    newMatchStory('enter-result', 'Enter result: Bo3 to 11', 'page', () => (
      <EnterStory names={NAMES} rules={rulesOf('ittf-11', 2)} />
    )),
    newMatchStory('enter-result-one-game', 'Enter result: 1 game, Cyrillic', 'page', () => (
      <EnterStory names={CYRILLIC} rules={rulesOf('ittf-11', 1)} />
    )),
    newMatchStory('enter-result-bo7', 'Enter result: Bo7 to 21, long names', 'page', () => (
      <EnterStory names={LONG} rules={rulesOf('legacy-21', 4)} />
    )),
  ],
};
