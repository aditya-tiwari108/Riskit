import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pips } from './game/dice';
import { limitedConnection } from './client/connection';

type DiceSurface = NonNullable<ReturnType<typeof import('./client/dice-renderer').attachDie>>;

export const Die = memo(function Die({ value, rolling = false, direction = 1 }: { value: number; rolling?: boolean; direction?: -1 | 1 }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<DiceSurface | null>(null);
  const latest = useRef({ value, rolling, direction });
  latest.current = { value, rolling, direction };
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    if (limitedConnection()) return;
    let mounted = true;
    void import('./client/dice-renderer').then(({ attachDie }) => {
      if (!mounted || !canvas.current) return;
      const { value, rolling, direction } = latest.current;
      surface.current = attachDie(canvas.current, value, setPainted);
      surface.current?.sync(value, rolling, direction);
    }).catch(() => { /* The flat face remains readable if WebGL is unavailable. */ });
    return () => {
      mounted = false;
      surface.current?.dispose();
      surface.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    surface.current?.sync(value, rolling, direction);
  }, [value, rolling, direction]);

  return <span className="die-scene" data-rolling={rolling} data-rendered={painted} role="img" aria-label={rolling ? 'Rolling die' : `Die showing ${value} on top`}>
    <span className="die-shadow" aria-hidden="true" />
    <canvas ref={canvas} className="die-canvas" aria-hidden="true" />
    {!painted && <span className="die-fallback" aria-hidden="true">
      {Array.from({ length: 9 }, (_, spot) => <span key={spot} className={pips[value].includes(spot) ? 'pip' : ''} />)}
    </span>}
  </span>;
});
