// T-936: the example picture opens above the template modal and Esc closes only that top layer.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExampleImage } from './example-image';

describe('ExampleImage', () => {
  it('opens and closes a lightbox; Esc and arrows do not reach the listeners underneath', () => {
    const underneath = vi.fn();
    document.addEventListener('keydown', underneath);
    render(<ExampleImage url="data:image/png;base64,AA==" label="Ảnh sản phẩm" />);
    const opener = screen.getByRole('button', { name: 'Xem ảnh ví dụ: Ảnh sản phẩm' });
    fireEvent.click(opener);
    const close = screen.getByRole('button', { name: 'Đóng ảnh ví dụ' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'ArrowRight' });
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(underneath).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    // Closed again: keys flow to the modal as before.
    fireEvent.keyDown(opener, { key: 'Escape' });
    expect(underneath).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', underneath);
  });
});
