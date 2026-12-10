import type { Story } from '../story';

export const foundationsStories: Story[] = [
  {
    id: 'foundations/smoke',
    title: 'Smoke',
    group: 'Foundations',
    surface: 'page',
    render: () => (
      <p className="p-4 text-base">
        The catalog renders a story on its own, under the production CSP.
      </p>
    ),
  },
];
