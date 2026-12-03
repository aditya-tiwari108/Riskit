import { useLayoutEffect, useRef } from 'react';

export const diceFlightDuration = 600;
const faces = [2, 5, 3, 4, 1, 6];
const pips: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const resultUp: Record<number, string> = {
  1: 'rotateX(0deg)', 2: 'rotateX(90deg)', 3: 'rotateZ(-90deg)',
  4: 'rotateZ(90deg)', 5: 'rotateX(-90deg)', 6: 'rotateX(180deg)',
};
const view = 'rotateX(-42deg) rotateY(-35deg)';

export function Die({ value, rolling = false, direction = 1 }: { value: number; rolling?: boolean; direction?: -1 | 1 }) {
  const cube = useRef<HTMLSpanElement>(null);
  const wasRolling = useRef(false);
  const yaw = useRef(0);
  const settled = `${view} rotateY(${yaw.current}deg) ${resultUp[value]}`;

  useLayoutEffect(() => {
    const node = cube.current;
    if (!node || wasRolling.current === rolling) return;
    wasRolling.current = rolling;
    const pose = getComputedStyle(node).transform;
    node.getAnimations().forEach((animation) => animation.cancel());
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (!rolling) {
      node.animate([{ transform: pose }, { transform: settled }], { duration: 145, easing: 'ease-out' });
      return;
    }

    // This varies the presentation only. The server supplies the actual dice values.
    const drift = direction * (10 + Math.random() * 22);
    const height = 42 + Math.random() * 32;
    const axis = `${.45 + Math.random() * .55}, ${Math.random() - .5}, ${drift < 0 ? -.66 : .66}`;
    const spin = 440 + Math.random() * 230;
    yaw.current = Math.round((Math.random() - .5) * 36);
    const frame = (x: number, y: number, angle: number) => `translate(${x}%, ${y}%) ${view} rotate3d(${axis}, ${angle}deg)`;
    node.animate([
      { transform: pose, offset: 0, easing: 'cubic-bezier(.13,.65,.35,1)' },
      { transform: frame(drift * .48, -height, spin * .37), offset: .37, easing: 'cubic-bezier(.55,.03,.93,.63)' },
      { transform: frame(drift, 0, spin * .77), offset: .76, easing: 'ease-out' },
      { transform: frame(drift * .83, -12, spin * .91), offset: .88, easing: 'ease-in' },
      { transform: frame(drift * .68, 0, spin), offset: 1 },
    ], { duration: diceFlightDuration, fill: 'forwards' });
  }, [rolling, settled, direction]);

  return <span className="die-scene" data-rolling={rolling} aria-label={rolling ? 'Rolling die' : `Die showing ${value} on top`}>
    <span className="die-shadow" aria-hidden="true" />
    <span ref={cube} className="die-cube" style={{ transform: settled }} aria-hidden="true">
      {faces.map((face, index) => <span className={`die-face die-face-${index}`} key={face} data-top={face === value}>
        {Array.from({ length: 9 }, (_, spot) => <span key={spot} className={pips[face].includes(spot) ? 'pip' : ''} />)}
      </span>)}
    </span>
  </span>;
}
