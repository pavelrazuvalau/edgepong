import type { CatalogItem } from '../../model/types';
import { flowStory } from './flow-story';

export const item: CatalogItem = {
  title: 'Enter result',
  description: 'Settings, the result form and summary over the in-memory core.',
  order: 2,
  stories: [
    flowStory(
      'enter-result',
      'Enter result: settings → form → summary, Cyrillic name (in-memory core)',
      (p) => p.anna,
    ),
  ],
};
