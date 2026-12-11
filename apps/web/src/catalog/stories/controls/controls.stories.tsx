import { useState } from 'react';
import '../../../shared/i18n';
import {
  Button,
  IconButton,
  ScoreField,
  SearchField,
  SegmentedControl,
  Stepper,
  Switch,
  TextField,
  type Surface,
} from '../../../shared/ui';
import type { CatalogItem } from '../../model/types';

const FORMATS = [
  { value: 'bo1', label: 'One game' },
  { value: 'bo3', label: 'Best of 3' },
  { value: 'bo5', label: 'Best of 5' },
  { value: 'bo7', label: 'Best of 7' },
] as const;
type Format = (typeof FORMATS)[number]['value'];

const WORDY_FORMATS = [
  { value: 'bo1', label: 'Single game' },
  { value: 'bo3', label: 'First to 2 wins' },
  { value: 'bo5', label: 'First to 3 wins' },
  { value: 'bo7', label: 'First to 4 wins' },
] as const;

const LONG_LABEL =
  'Name of the player as it appears on the leaderboard and in every match, including a very long surname';

const Icon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2">
    <path d="M9 14l-4-4 4-4M5 10h9a5 5 0 010 10h-3" />
  </svg>
);

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h2 className="font-display text-lead font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Buttons({ surface }: { surface: Surface }) {
  return (
    <Row title="Buttons">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" surface={surface}>
          Primary
        </Button>
        <Button variant="secondary" surface={surface}>
          Secondary
        </Button>
        <Button variant="quiet" surface={surface}>
          Quiet
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" surface={surface} disabled>
          Disabled
        </Button>
        <Button variant="secondary" surface={surface} disabled>
          Disabled
        </Button>
        <Button variant="quiet" surface={surface} disabled>
          Disabled
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" surface={surface} busy>
          Saving
        </Button>
        <Button variant="secondary" surface={surface} busy>
          Saving
        </Button>
        <Button variant="primary" surface={surface} className="w-full">
          Start a match with a very long button label
        </Button>
        <IconButton label="Undo" surface={surface}>
          <Icon />
        </IconButton>
      </div>
    </Row>
  );
}

function ScoresAndStepper({ surface }: { surface: Surface }) {
  const [points, setPoints] = useState(7);
  const [score, setScore] = useState<number | null>(11);
  return (
    <Row title="Score and stepper">
      <div className="flex items-end gap-4">
        <ScoreField label="Ana" value={score} onChange={setScore} max={99} surface={surface} />
        <ScoreField
          label="Борис"
          value={null}
          onChange={() => undefined}
          max={99}
          surface={surface}
        />
      </div>
      <Stepper label="Ana points" value={points} min={0} onChange={setPoints} surface={surface} />
      <Stepper label="Борис" value={0} min={0} onChange={() => undefined} surface={surface} />
    </Row>
  );
}

function Fields({ surface }: { surface: Surface }) {
  const [format, setFormat] = useState<Format>('bo3');
  const [cyrillic, setCyrillic] = useState<Format>('bo5');
  const [sound, setSound] = useState(true);
  const [name, setName] = useState('');
  return (
    <div className="flex flex-col gap-6 p-4">
      <Buttons surface={surface} />
      <Row title="Segmented control, 4 options">
        <SegmentedControl<Format>
          label="Format"
          options={FORMATS}
          value={format}
          onChange={setFormat}
          surface={surface}
        />
        <SegmentedControl<Format>
          label="Format"
          options={WORDY_FORMATS}
          value={cyrillic}
          onChange={setCyrillic}
          surface={surface}
        />
      </Row>
      <Row title="Switch">
        <Switch label="Announce the score" checked={sound} onChange={setSound} surface={surface} />
        <Switch label="Switch off" checked={false} onChange={() => undefined} surface={surface} />
        <Switch label="Disabled" checked onChange={() => undefined} surface={surface} disabled />
      </Row>
      <Row title="Fields">
        <TextField label="Player name" value={name} onChange={setName} surface={surface} />
        <TextField label={LONG_LABEL} value="" onChange={() => undefined} surface={surface} />
        <TextField
          label="Player name"
          value="Александр Константинопольский"
          onChange={() => undefined}
          error="This name is already taken"
          surface={surface}
        />
        <TextField
          label="Disabled"
          value="Ana"
          onChange={() => undefined}
          surface={surface}
          disabled
        />
        <SearchField surface={surface} onQuery={() => undefined} />
      </Row>
      <ScoresAndStepper surface={surface} />
    </div>
  );
}

/** The checked segment is the only tab stop: the sweep presses Tab on `focus-*` stories to show its ring. */
function FocusedSegment({ surface }: { surface: Surface }) {
  return (
    <div className="p-4">
      <SegmentedControl<Format>
        label="Format"
        options={FORMATS}
        value="bo3"
        onChange={() => undefined}
        surface={surface}
      />
    </div>
  );
}

// A deliberately long Cyrillic word: stress test for one-word overflow.
const LONG_WORD = [
  { value: 'bo1', label: 'Yes' },
  { value: 'bo3', label: 'Электроэнцефалографический' },
] as const;

export const item: CatalogItem = {
  title: 'Controls',
  description: 'Every form control on the page and on the table surface.',
  keywords: [
    'Button',
    'Icon button',
    'Score field',
    'Search field',
    'Segmented control',
    'Stepper',
    'Switch',
    'Text field',
  ],
  stories: [
    {
      id: 'controls/page',
      title: 'Controls on the page',
      surface: 'page',
      render: () => <Fields surface="page" />,
    },
    {
      id: 'controls/table',
      title: 'Controls on the table',
      surface: 'table',
      render: () => <Fields surface="table" />,
    },
    {
      id: 'controls/focus-page',
      title: 'Focused checked segment on the page',
      surface: 'page',
      render: () => <FocusedSegment surface="page" />,
    },
    {
      id: 'controls/focus-table',
      title: 'Focused checked segment on the table',
      surface: 'table',
      render: () => <FocusedSegment surface="table" />,
    },
    {
      id: 'controls/long-word',
      title: 'Segment with one long Cyrillic word',
      surface: 'page',
      render: () => (
        <div className="p-4">
          <SegmentedControl<'bo1' | 'bo3'>
            label="Format"
            options={LONG_WORD}
            value="bo3"
            onChange={() => undefined}
          />
        </div>
      ),
    },
  ],
};
