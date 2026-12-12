import '../../../shared/i18n';
import { Court, type CourtProps } from '../../../shared/ui';
import { Frame } from './court-frame';
import { CYRILLIC, LONG_WORD, NAME_45, side } from './sides';
import type { CatalogItem, Story } from '../../model/types';

const court = (
  id: string,
  title: string,
  props: Omit<CourtProps, 'swapKey'>,
  wide = false,
): Story => ({
  id: `court/${id}`,
  title,
  surface: 'table',
  render: () => (
    <Frame wide={wide}>
      <Court {...props} swapKey={0} />
    </Frame>
  ),
});

export const item: CatalogItem = {
  title: 'Court',
  description:
    'The scorer court: serve, 10 : 10, two-digit scores, long names, remote digits, keyboard focus.',
  keywords: ['Serve ball'],
  order: 1,
  stories: [
    court('start', 'Court 0:0, serve left', {
      left: side('Anna', 0),
      right: side('Boris', 0),
      server: 'left',
    }),
    court('ten-all-left', 'Court 10:10, left serves', {
      left: side('Anna', 10, 1),
      right: side('Boris', 10, 1),
      server: 'left',
    }),
    court('ten-all-right', 'Court 10:10, right serves', {
      left: side('Anna', 10, 1),
      right: side('Boris', 10, 1),
      server: 'right',
    }),
    court('deuce', 'Court 23:21 (two digits)', {
      left: side('Anna', 23, 2),
      right: side('Boris', 21, 1),
      server: 'right',
    }),
    court('long-names', 'Court with 45-character and Cyrillic names', {
      left: side(NAME_45, 8, 0, { marks: ['yellow'] }),
      right: side(CYRILLIC, 9, 0, { marks: ['yellow', 'red'] }),
      server: 'left',
    }),
    court('long-word', 'Court with one long word and Cyrillic', {
      left: side(LONG_WORD, 11, 1),
      right: side('Ёжик', 4, 0),
      server: 'right',
    }),
    court('one-game', 'Court in a one-game match: no games chip', {
      left: side('Anna', 4),
      right: side('Boris', 3),
      server: 'left',
      showGames: false,
    }),
    court(
      'remote',
      'Court, remote layout digits',
      { left: side('Anna', 23, 2), right: side('Boris', 21, 1), server: 'left', size: 'remote' },
      true,
    ),
    {
      id: 'court/focus-table',
      title: 'Court, keyboard focus on the left half',
      surface: 'table',
      render: () => (
        <Frame>
          <Court left={side('Anna', 3)} right={side('Boris', 5)} server="left" swapKey={0} />
        </Frame>
      ),
    },
  ],
};
