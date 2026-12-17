import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME } from './index.js';

describe('@ugc/shared scaffold', () => {
  it('exports package name', () => {
    expect(PACKAGE_NAME).toBe('@ugc/shared');
  });
});
