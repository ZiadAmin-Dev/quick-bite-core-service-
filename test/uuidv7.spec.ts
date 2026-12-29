import { describe, expect, it } from 'vitest';
import { newUuidV7 } from '../src/lib/utils/id';

describe('newUuidV7 (blueprint §9.1)', () => {
  it('produces RFC 4122 version 7 UUIDs with the right variant', () => {
    const id = newUuidV7();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('is time-ordered for increasing timestamps', () => {
    const a = newUuidV7(1_700_000_000_000);
    const b = newUuidV7(1_700_000_000_001);
    expect(a < b).toBe(true);
  });
});
