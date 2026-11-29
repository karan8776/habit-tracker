import { describe, expect, it } from 'vitest';
import { createQueryClient } from './query-client';

describe('createQueryClient', () => {
  it('keeps cached data nobody is looking at (e.g. just restored from the device)', async () => {
    const client = createQueryClient();
    client.setQueryData(['habits'], ['restored']);
    // A garbage-collection delay above 2^31 - 1 ms overflows timers, which then fire at once.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(client.getQueryData(['habits'])).toEqual(['restored']);
  });
});
