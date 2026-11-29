import { describe, expect, it } from 'vitest';
import { DiskSpaceCheck, MIN_FREE_DISK_BYTES, type StatFs } from './disk-space.check.js';

const stat =
  (bavail: number, bsize = 4096): StatFs =>
  () =>
    Promise.resolve({ bavail, bsize });

describe('DiskSpaceCheck', () => {
  it('is ok at exactly the threshold', async () => {
    const check = new DiskSpaceCheck('/data', stat(MIN_FREE_DISK_BYTES / 4096));
    expect(await check.run()).toEqual({ status: 'ok' });
  });

  it('fails below the threshold with the free amount', async () => {
    const check = new DiskSpaceCheck('/data', stat(MIN_FREE_DISK_BYTES / 4096 - 1));
    const result = await check.run();
    expect(result.status).toBe('fail');
    expect(result.detail).toContain('MiB free');
  });

  it('fails when statfs throws', async () => {
    const check = new DiskSpaceCheck('/data', () => Promise.reject(new Error('EIO')));
    expect(await check.run()).toEqual({ status: 'fail', detail: 'cannot read disk usage' });
  });
});
