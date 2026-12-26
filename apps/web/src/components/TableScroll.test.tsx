import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TableScroll } from './TableScroll.tsx';

const table = (
  <table>
    <tbody>
      <tr>
        <td>Cell</td>
      </tr>
    </tbody>
  </table>
);

/** jsdom lays nothing out, so the test says how wide the box and its content are. */
function layOut(box: HTMLElement, sizes: { box: number; content: number; scrolled: number }) {
  Object.defineProperty(box, 'clientWidth', { configurable: true, value: sizes.box });
  Object.defineProperty(box, 'scrollWidth', { configurable: true, value: sizes.content });
  Object.defineProperty(box, 'scrollLeft', { configurable: true, value: sizes.scrolled });
}

function scrollTo(box: HTMLElement, sizes: { box: number; content: number; scrolled: number }) {
  layOut(box, sizes);
  fireEvent.scroll(box);
}

describe('TableScroll', () => {
  it('marks the edges that have more columns behind them', () => {
    render(<TableScroll label="Budget">{table}</TableScroll>);
    const box = screen.getByRole('region', { name: 'Budget' });
    expect(box).not.toHaveAttribute('data-more');

    scrollTo(box, { box: 356, content: 780, scrolled: 0 });
    expect(box).toHaveAttribute('data-more', 'end');

    scrollTo(box, { box: 356, content: 780, scrolled: 200 });
    expect(box).toHaveAttribute('data-more', 'start end');

    scrollTo(box, { box: 356, content: 780, scrolled: 424 });
    expect(box).toHaveAttribute('data-more', 'start');
  });

  it('marks nothing on a table that fits', () => {
    render(<TableScroll label="Budget">{table}</TableScroll>);
    const box = screen.getByRole('region', { name: 'Budget' });

    scrollTo(box, { box: 356, content: 780, scrolled: 0 });
    scrollTo(box, { box: 900, content: 900, scrolled: 0 });
    expect(box).not.toHaveAttribute('data-more');
  });

  it('looks again when the table is drawn again', () => {
    const { rerender } = render(<TableScroll label="Budget">{table}</TableScroll>);
    const box = screen.getByRole('region', { name: 'Budget' });

    layOut(box, { box: 356, content: 780, scrolled: 0 });
    rerender(<TableScroll label="Budget">{table}</TableScroll>);
    expect(box).toHaveAttribute('data-more', 'end');
  });

  it('is a region the keyboard can focus only when it has a name', () => {
    const { container } = render(<TableScroll>{table}</TableScroll>);
    const box = container.querySelector('.table-scroll');

    expect(box).not.toHaveAttribute('role');
    expect(box).not.toHaveAttribute('tabindex');
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
