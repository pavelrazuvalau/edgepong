import type { Clock } from '@edgepong/app-core';

/** The device's wall clock (epoch ms): the core's `Clock` in the app. Tests inject their own clock instead. */
export const systemClock: Clock = { now: () => Date.now() };
