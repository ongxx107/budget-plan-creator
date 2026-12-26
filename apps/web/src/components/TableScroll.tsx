import type { ReactNode } from 'react';
import { useScrollEdges } from './useScrollEdges.ts';

interface TableScrollProps {
  /** Names the table as a region of the page, which the keyboard can then focus and scroll. */
  label?: string;
  children: ReactNode;
}

/** A table that scrolls sideways inside its card where the screen is narrower than its columns. */
export function TableScroll({ label, children }: TableScrollProps) {
  const box = useScrollEdges<HTMLDivElement>();
  const region = label ? ({ tabIndex: 0, role: 'region', 'aria-label': label } as const) : {};
  return (
    <div ref={box} className="table-scroll" {...region}>
      {children}
    </div>
  );
}
