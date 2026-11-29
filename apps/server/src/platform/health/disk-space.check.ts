import { statfs } from 'node:fs/promises';
import type { CheckResult } from '@edgepong/contracts';
import type { ReadinessCheck } from './readiness-check.js';

export const MIN_FREE_DISK_BYTES = 256 * 1024 * 1024;

export type StatFs = (path: string) => Promise<{ bavail: number; bsize: number }>;

export class DiskSpaceCheck implements ReadinessCheck {
  readonly name = 'diskSpace';

  constructor(
    private readonly dataDir: string,
    private readonly stat: StatFs = (path) => statfs(path),
  ) {}

  async run(): Promise<CheckResult> {
    try {
      const { bavail, bsize } = await this.stat(this.dataDir);
      const free = bavail * bsize;
      if (free >= MIN_FREE_DISK_BYTES) return { status: 'ok' };
      return {
        status: 'fail',
        detail: `${Math.floor(free / 1024 / 1024)} MiB free, need ${MIN_FREE_DISK_BYTES / 1024 / 1024} MiB`,
      };
    } catch {
      return { status: 'fail', detail: 'cannot read disk usage' };
    }
  }
}
