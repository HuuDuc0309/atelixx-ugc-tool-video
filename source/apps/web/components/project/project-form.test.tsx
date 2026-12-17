// Project form validation against the two sample templates (work_space/templates/*/template.json).
// jsdom + @testing-library/react, no EventSource / network involved.
// (No jest-dom in this workspace: assertions use plain DOM checks + manual cleanup.)
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { GetProjectRes } from '@ugc/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectForm, submissionIssues } from './project-form';
import { emptyProjectInput, type ProjectInput } from './project-input';

afterEach(cleanup);

// Same inputSchema as work_space/templates/{counter-promo,simple-showcase}/template.json.
const counterPromo: GetProjectRes['template'] = {
  slug: 'counter-promo',
  name: 'Video giới thiệu tại quầy',
  description: '',
  coverUrl: null,
  inputSchema: {
    textFields: [
      {
        key: 'storeName',
        label: 'Tên cửa hàng',
        placeholder: 'Ví dụ: Shop sữa Mẹ Bông',
        required: true,
        maxLength: 60,
        multiline: false,
      },
      {
        key: 'deal',
        label: 'Ưu đãi muốn nói trong video',
        placeholder: 'Ví dụ: Mua 2 lốc tặng 1 hộp',
        required: false,
        maxLength: 120,
        multiline: false,
      },
    ],
    imageSlots: [
      { key: 'product', label: 'Ảnh sản phẩm', hint: 'Chụp rõ mặt trước.', min: 1, max: 3 },
      { key: 'character', label: 'Ảnh nhân viên', hint: 'Ảnh rõ mặt.', min: 1, max: 2 },
      { key: 'store', label: 'Ảnh quầy / cửa hàng', min: 0, max: 1 },
    ],
  },
};

const simpleShowcase: GetProjectRes['template'] = {
  slug: 'simple-showcase',
  name: 'Video cận cảnh sản phẩm',
  description: '',
  coverUrl: null,
  inputSchema: {
    textFields: [
      {
        key: 'highlight',
        label: 'Điểm muốn làm nổi bật',
        placeholder: 'Ví dụ: hộp mới, hương vani',
        required: false,
        maxLength: 80,
        multiline: false,
      },
    ],
    imageSlots: [{ key: 'product', label: 'Ảnh sản phẩm', min: 1, max: 4 }],
  },
};

function png(name: string, size = 1000): File {
  return new File([new Uint8Array(size)], name, { type: 'image/png' });
}

function snapshotOf(template: GetProjectRes['template']): GetProjectRes {
  return {
    project: {
      id: 'p1',
      title: template.name,
      templateSlug: template.slug,
      status: 'draft',
      inputValues: {},
      note: '',
      referenceImages: [],
      createdAt: '2026-12-17T09:00:00.000Z',
      updatedAt: '2026-12-17T09:00:00.000Z',
      completedAt: null,
    },
    template,
    messages: [],
    run: null,
    result: null,
    lastEventSeq: 0,
  };
}

function renderForm(template: GetProjectRes['template'], input?: Partial<ProjectInput>, busy = false) {
  const value: ProjectInput = { ...emptyProjectInput, ...input };
  const onChange = vi.fn();
  render(
    <ProjectForm
      snapshot={snapshotOf(template)}
      input={value}
      onChange={onChange}
      onSubmit={() => {}}
      busy={busy}
      error={null}
      imageUrl={() => 'blob:x'}
    />,
  );
  return onChange;
}

// --- validation (pure) --------------------------------------------------------------------

describe('submissionIssues (validateSubmission wrapper)', () => {
  it('counter-promo: missing storeName and both required slots → 3 issues', () => {
    const issues = submissionIssues(snapshotOf(counterPromo), emptyProjectInput);
    expect(issues.map((i) => i.field).sort()).toEqual([
      'images.character',
      'images.product',
      'inputValues.storeName',
    ]);
  });

  it('counter-promo: one product image + one staff image but no storeName → only storeName', () => {
    const input: ProjectInput = {
      inputValues: {},
      note: '',
      images: [
        { id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' },
        { id: '2', slot: 'character', file: png('b.png'), url: 'blob:2' },
      ],
    };
    expect(submissionIssues(snapshotOf(counterPromo), input).map((i) => i.field)).toEqual([
      'inputValues.storeName',
    ]);
  });

  it('counter-promo: empty storeName counts as missing', () => {
    const input: ProjectInput = {
      inputValues: { storeName: '   ' },
      note: '',
      images: [
        { id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' },
        { id: '2', slot: 'character', file: png('b.png'), url: 'blob:2' },
      ],
    };
    expect(submissionIssues(snapshotOf(counterPromo), input)).toHaveLength(1);
  });

  it('simple-showcase: no text required — only the product image blocks submit', () => {
    const issues = submissionIssues(snapshotOf(simpleShowcase), emptyProjectInput);
    expect(issues.map((i) => i.field)).toEqual(['images.product']);
  });

  it('simple-showcase: optional highlight over maxLength is reported', () => {
    const input: ProjectInput = {
      inputValues: { highlight: 'x'.repeat(81) },
      note: '',
      images: [{ id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' }],
    };
    const issues = submissionIssues(snapshotOf(simpleShowcase), input);
    expect(issues.map((i) => i.field)).toEqual(['inputValues.highlight']);
  });

  it('too many images for a slot is reported (counter-promo product max 3)', () => {
    const input: ProjectInput = {
      inputValues: { storeName: 'Shop A' },
      note: '',
      images: [
        { id: '1', slot: 'product', file: png('1.png'), url: 'blob:1' },
        { id: '2', slot: 'product', file: png('2.png'), url: 'blob:2' },
        { id: '3', slot: 'product', file: png('3.png'), url: 'blob:3' },
        { id: '4', slot: 'product', file: png('4.png'), url: 'blob:4' },
        { id: '5', slot: 'character', file: png('5.png'), url: 'blob:5' },
      ],
    };
    const issues = submissionIssues(snapshotOf(counterPromo), input);
    expect(issues.some((i) => i.field === 'images.product')).toBe(true);
  });

  it('both templates fully filled → no issues', () => {
    const counterInput: ProjectInput = {
      inputValues: { storeName: 'Shop A', deal: 'Mua 2 tặng 1' },
      note: '',
      images: [
        { id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' },
        { id: '2', slot: 'character', file: png('b.png'), url: 'blob:2' },
      ],
    };
    expect(submissionIssues(snapshotOf(counterPromo), counterInput)).toHaveLength(0);

    const showcaseInput: ProjectInput = {
      inputValues: { highlight: 'hộp mới' },
      note: '',
      images: [{ id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' }],
    };
    expect(submissionIssues(snapshotOf(simpleShowcase), showcaseInput)).toHaveLength(0);
  });
});

// --- rendered form ------------------------------------------------------------------------

describe('ProjectForm', () => {
  it('counter-promo: 3 image slots + 2 text fields + note, submit disabled with missing list', () => {
    const onChange = renderForm(counterPromo);

    expect(screen.getByRole('group', { name: 'Ảnh sản phẩm' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Ảnh nhân viên' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Ảnh quầy / cửa hàng' })).toBeTruthy();
    expect(screen.getByLabelText('Tên cửa hàng *')).toBeTruthy();
    expect(screen.getByLabelText('Ưu đãi muốn nói trong video')).toBeTruthy();
    expect(screen.getByPlaceholderText('Mô tả thêm (không bắt buộc)')).toBeTruthy();

    const submit = screen.getByRole('button', { name: 'Gửi' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(screen.getByText(/Còn thiếu/).textContent).toContain('Tên cửa hàng');

    // Filling the text still leaves the two required image slots missing.
    fireEvent.change(screen.getByLabelText('Tên cửa hàng *'), { target: { value: 'Shop A' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ inputValues: { storeName: 'Shop A' } }));
  });

  it('counter-promo: text field carries maxLength from the template', () => {
    renderForm(counterPromo);
    expect(screen.getByLabelText('Tên cửa hàng *').getAttribute('maxlength')).toBe('60');
    expect(screen.getByLabelText('Ưu đãi muốn nói trong video').getAttribute('maxlength')).toBe('120');
  });

  it('multiline flag renders a textarea', () => {
    renderForm({
      ...counterPromo,
      inputSchema: {
        ...counterPromo.inputSchema,
        textFields: [{ ...counterPromo.inputSchema.textFields[1]!, multiline: true }],
      },
    });
    expect(screen.getByLabelText('Ưu đãi muốn nói trong video').tagName).toBe('TEXTAREA');
  });

  it('simple-showcase: optional field present, missing image shows the slot label', () => {
    renderForm(simpleShowcase);
    expect(screen.getByLabelText('Điểm muốn làm nổi bật')).toBeTruthy();
    expect(screen.queryByLabelText('Tên cửa hàng *')).toBeNull();
    // Slot label (group) + the "missing" message both mention the slot.
    expect(screen.getAllByText(/Ảnh sản phẩm/).length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: 'Gửi' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('busy disables the main button and every field', () => {
    renderForm(
      simpleShowcase,
      { images: [{ id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' }] },
      true,
    );
    expect((screen.getByRole('button', { name: 'Gửi' }) as HTMLButtonElement).disabled).toBe(true);
    // Disabled via the <fieldset disabled> wrapper.
    expect(screen.getByLabelText('Điểm muốn làm nổi bật').matches(':disabled')).toBe(true);
  });

  it('enabled with complete input → submit calls onSubmit once', () => {
    const onSubmit = vi.fn();
    render(
      <ProjectForm
        snapshot={snapshotOf(simpleShowcase)}
        input={{ inputValues: {}, note: '', images: [{ id: '1', slot: 'product', file: png('a.png'), url: 'blob:1' }] }}
        onChange={() => {}}
        onSubmit={onSubmit}
        busy={false}
        error={null}
        imageUrl={() => 'blob:x'}
      />,
    );
    const submit = screen.getByRole('button', { name: 'Gửi' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.submit(submit.closest('form')!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
