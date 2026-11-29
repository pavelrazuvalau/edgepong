import { expect, test } from '@playwright/test';

test('healthz is 200', async ({ request }) => {
  const res = await request.get('/healthz');
  expect(res.status()).toBe(200);
});

test('readyz is 200 and ready', async ({ request }) => {
  const res = await request.get('/readyz');
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: 'ready' });
});
