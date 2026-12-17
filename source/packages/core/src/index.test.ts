import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('@ugc/core scaffold', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/core');
  });
});
