import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useThemeColor } from '@/src/hooks/use-theme-color';

type StackCard = { label: string; content: ReactNode };

const CARD_GAP = 12;
const cardStride = (viewport: HTMLDivElement) => viewport.clientHeight + CARD_GAP;

export default function CardStack({ cards }: { cards: StackCard[] }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const activeColor = useThemeColor({}, 'text');
  const inactiveColor = useThemeColor({ light: '#B2BDB6', dark: '#58665F' }, 'tabIconDefault');

  const goTo = useCallback((index: number) => {
    const viewport = viewportRef.current;
    viewport?.scrollTo({
      top: index * cardStride(viewport),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let lastWheel = -Infinity;
    let handled = false;

    // A wheel gesture advances one card. Trackpad momentum stays with that gesture.
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      if (event.timeStamp - lastWheel > 150) {
        const current = Math.round(viewport.scrollTop / cardStride(viewport));
        const next = current + Math.sign(event.deltaY);
        handled = next >= 0 && next < cards.length;
        if (handled) goTo(next);
      }
      lastWheel = event.timeStamp;
      if (handled) event.preventDefault();
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, [cards.length, goTo]);

  return (
    <div style={styles.stack}>
      <div
        ref={viewportRef}
        role="group"
        aria-label="Dashboard cards"
        style={styles.viewport}
        onScroll={({ currentTarget }) => {
          const index = Math.round(currentTarget.scrollTop / cardStride(currentTarget));
          if (currentTarget.clientHeight > 0) setActive(index);
        }}
      >
        {cards.map(({ label, content }, index) => (
          <div key={label} inert={index !== active} style={styles.page}>
            {content}
          </div>
        ))}
      </div>
      <div role="group" aria-label="Choose dashboard card" style={styles.controls}>
        {cards.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-label={`Show ${label}`}
            aria-pressed={active === index}
            title={label}
            onClick={() => goTo(index)}
            onKeyDown={(event) => {
              const direction = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
              if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
              event.preventDefault();
              const next = (index + direction + cards.length) % cards.length;
              goTo(next);
              const target = event.currentTarget.parentElement?.children[next];
              if (target instanceof HTMLElement) target.focus();
            }}
            style={styles.button}
          >
            <span
              style={{
                ...styles.dot,
                backgroundColor: active === index ? activeColor : inactiveColor,
              }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

const styles = {
  stack: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 0,
    minWidth: 0,
  },
  viewport: {
    display: 'flex',
    flexDirection: 'column',
    gap: CARD_GAP,
    flex: 1,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'auto',
    scrollbarWidth: 'none',
    scrollSnapType: 'y mandatory',
  },
  page: {
    height: '100%',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    scrollSnapAlign: 'start',
    scrollSnapStop: 'always',
  },
  controls: {
    position: 'absolute',
    right: 1,
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    flexDirection: 'column',
  },
  button: {
    display: 'grid',
    placeItems: 'center',
    width: 14,
    height: 24,
    border: 0,
    borderRadius: 5,
    background: 'none',
    padding: 0,
    cursor: 'pointer',
  },
  dot: { width: 6, height: 6, borderRadius: '50%' },
} satisfies Record<string, React.CSSProperties>;
