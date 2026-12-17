import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('@ugc/db scaffold', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/db');
  });
});
