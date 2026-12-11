import { controlsStories } from './stories/controls.stories';
import { structureStories } from './stories/structure.stories';
import { overlaysStories } from './stories/overlays.stories';
import { tableStories } from './stories/table.stories';
import { scorerStories } from './stories/scorer.stories';
import { summaryStories } from './stories/summary.stories';
import { newMatchStories } from './stories/new-match.stories';
import { foundationsStories } from './stories/foundations.stories';
import { flowStories } from './flows/flows.stories';
import type { Story } from './story';

export type { Story } from './story';

declare global {
  interface Window {
    /**
     * Read by the Playwright suite (e2e/catalog): every story id, and the summary's lengths with motion
     * (`storyMs[games]` for a match with a winner; `saveToEloMs` from Confirm to the Elo block; `eloMs` from the
     * Elo block to the final actions).
     */
    __CATALOG__?: {
      ids: string[];
      summary: { storyMs: number[]; saveToEloMs: number; eloMs: number };
    };
  }
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const stories: Story[] = [];

export function registerStories(list: Story[]): void {
  for (const story of list) {
    if (!ID.test(story.id))
      throw new Error(`catalog: story id "${story.id}" is not <group>/<name>`);
    if (stories.some((s) => s.id === story.id))
      throw new Error(`catalog: duplicate story id "${story.id}"`);
    stories.push(story);
  }
}

export function allStories(): readonly Story[] {
  return stories;
}

export function findStory(id: string): Story | undefined {
  return stories.find((s) => s.id === id);
}

// Every *.stories.tsx file is registered here, once.
registerStories(foundationsStories);
registerStories(controlsStories);
registerStories(structureStories);
registerStories(overlaysStories);
registerStories(tableStories);
registerStories(scorerStories);
registerStories(summaryStories);
registerStories(newMatchStories);
registerStories(flowStories);
