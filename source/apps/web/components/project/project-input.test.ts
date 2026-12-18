// Pure helpers between the api snapshot and the draft form state.
import { MAX_NOTE_CHARS } from '@ugc/core';
import { describe, expect, it } from 'vitest';
import { emptyProjectInput, inputFromSnapshot, sanitizeInput } from './project-input';
import { submissionIssues } from './project-form';
import { counterPromoSnapshot, doneSnapshot, failedSnapshot, runningSnapshot } from './test-snapshots';

describe('inputFromSnapshot', () => {
  it('rebuilds text values, note and server-stored images (reload mid-run)', () => {
    const input = inputFromSnapshot(runningSnapshot);
    expect(input.inputValues).toEqual({ storeName: 'Shop A' });
    expect(input.note).toBe('Quay cận cảnh mặt hộp.');
    expect(input.images).toEqual([
      { id: 'img-1', slot: 'product', file: null, url: 'http://localhost:4000/api/projects/p-running/images/img-1' },
    ]);
  });

  it('a completed project restores the submitted input too (locked screen)', () => {
    const input = inputFromSnapshot(doneSnapshot);
    expect(input.inputValues.storeName).toBe('Shop A');
    expect(input.images).toHaveLength(1);
  });
});

describe('sanitizeInput', () => {
  it('drops keys not in the template and clamps to maxLength / note limit', () => {
    const raw = {
      inputValues: { storeName: 'S'.repeat(70), hack: 'x', deal: 'Mua 2 tặng 1' },
      note: 'n'.repeat(1000),
      images: [],
    };
    const clean = sanitizeInput(raw, counterPromoSnapshot.template);
    expect(Object.keys(clean.inputValues)).toEqual(['storeName', 'deal']);
    expect(clean.inputValues.storeName).toHaveLength(60);
    expect(clean.note).toHaveLength(MAX_NOTE_CHARS);
  });

  it('empty input stays empty', () => {
    expect(sanitizeInput(emptyProjectInput, counterPromoSnapshot.template)).toEqual({
      inputValues: { storeName: '', deal: '' },
      note: '',
      images: [],
    });
  });

  it('sanitized input passes validateSubmission when the required slot is filled', () => {
    const raw = {
      inputValues: { storeName: 'Shop A' },
      note: '',
      images: [
        { id: '1', slot: 'product', file: null, url: 'blob:1' },
        { id: '2', slot: 'character', file: null, url: 'blob:2' },
      ],
    };
    expect(submissionIssues(counterPromoSnapshot.template, raw)).toEqual([]);
  });
});
