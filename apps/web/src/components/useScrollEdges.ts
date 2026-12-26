import { useEffect, useRef, type RefObject } from 'react';

/**
 * Marks a box that scrolls sideways with the sides that have more to show, as
 * `data-more="start end"`, so the stylesheet can fade those edges. A phone draws no scrollbar
 * until the box is being scrolled, so a box whose content happens to end at its edge looks whole.
 */
export function useScrollEdges<T extends HTMLElement>(): RefObject<T | null> {
  const box = useRef<T>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const mark = () => markEdges(element);
    element.addEventListener('scroll', mark, { passive: true });
    // jsdom has no layout and so no ResizeObserver; a browser always has one.
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(mark);
    observer?.observe(element);
    return () => {
      element.removeEventListener('scroll', mark);
      observer?.disconnect();
    };
  }, []);

  // What the box holds can change with any render.
  useEffect(() => {
    if (box.current) markEdges(box.current);
  });

  return box;
}

function markEdges(element: HTMLElement): void {
  const hidden = element.scrollWidth - element.clientWidth;
  const sides = [
    ...(element.scrollLeft > 1 ? ['start'] : []),
    ...(element.scrollLeft < hidden - 1 ? ['end'] : []),
  ];
  if (sides.length > 0) element.dataset.more = sides.join(' ');
  else delete element.dataset.more;
}
