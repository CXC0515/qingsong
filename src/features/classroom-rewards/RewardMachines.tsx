import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { tiers, type Pending } from '../../domain/classroomRewards';
import { SlotArt, SlotIcon, useSlotArtPrefix } from './SlotIcon';

const capsules = [
  [23, 173, -23], [65, 173, 13], [107, 173, -35], [149, 173, 21], [191, 173, 31],
  [44, 138, 15], [86, 138, -19], [128, 138, 28], [170, 138, -12],
];
const chamberTiers = ['uncommon', 'rare', 'precious', 'common', 'rare', 'uncommon', 'gold', 'common', 'epic'];

type Capsule = { element: HTMLElement; x: number; y: number; angle: number; vx: number; vy: number; spin: number };
const capsuleRadius = 19;

function containCapsule(ball: Capsule) {
  const left = 20;
  const right = 193;
  const floor = 173;
  if (ball.x < left || ball.x > right) {
    ball.x = Math.max(left, Math.min(right, ball.x));
    ball.vx *= -.72;
  }
  if (ball.y > floor) {
    ball.y = floor;
    ball.vy = Math.abs(ball.vy) > 42 ? -Math.abs(ball.vy) * .62 : 0;
    ball.vx *= .91;
    ball.spin += (ball.vx * 2.2 - ball.spin) * .22;
  }
  // The rounded roof redirects upward momentum back into the hopper.
  if (ball.y < 87) {
    const dx = ball.x - 106.5;
    const dy = ball.y - 87;
    const distance = Math.hypot(dx, dy);
    if (distance > 69) {
      const nx = dx / distance;
      const ny = dy / distance;
      const speed = Math.max(0, ball.vx * nx + ball.vy * ny);
      ball.x = 106.5 + nx * 69;
      ball.y = 87 + ny * 69;
      ball.vx -= 1.74 * speed * nx;
      ball.vy -= 1.74 * speed * ny;
    }
  }
}

function collideCapsules(a: Capsule, b: Capsule) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const overlap = capsuleRadius * 2 - distance;
  if (overlap <= 0) return;
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  const correction = overlap * .49;
  a.x -= nx * correction;
  a.y -= ny * correction;
  b.x += nx * correction;
  b.y += ny * correction;
  const relativeSpeed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relativeSpeed >= 0) return;
  const impulse = -relativeSpeed * .84;
  const twist = ((b.vx - a.vx) * -ny + (b.vy - a.vy) * nx) * .55;
  a.vx -= impulse * nx;
  a.vy -= impulse * ny;
  b.vx += impulse * nx;
  b.vy += impulse * ny;
  a.spin += twist;
  b.spin += twist;
}

function startHopperMotion(hopperBalls: Capsule[]) {
  let hopperFrame = 0;
  const step = 1 / 120;
  let previous = performance.now();
  let remainder = 0;
  let elapsed = 0;
  let nextKick = .16;
  let kickDirection = Math.random() < .5 ? -1 : 1;
  for (const ball of hopperBalls) {
    ball.vx = (Math.random() - .5) * 250;
    ball.vy = -245 - Math.random() * 175;
    ball.spin = (Math.random() - .5) * 620;
  }
  function frame(now: number) {
    remainder += Math.min(.05, (now - previous) / 1000);
    previous = now;
    while (remainder >= step) {
      elapsed += step;
      remainder -= step;
      if (elapsed >= nextKick && elapsed < 1.17) {
        const lowest = [...hopperBalls].sort((a, b) => b.y - a.y).slice(0, 4);
        for (const ball of lowest) {
          ball.vx += kickDirection * (70 + Math.random() * 120);
          ball.vy -= 155 + Math.random() * 145;
        }
        nextKick += .21 + Math.random() * .12;
        kickDirection *= -1;
      }
      for (const ball of hopperBalls) {
        ball.vy += 1040 * step;
        ball.vx *= .997;
        ball.spin *= .993;
        ball.x += ball.vx * step;
        ball.y += ball.vy * step;
        ball.angle += ball.spin * step;
        containCapsule(ball);
      }
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < hopperBalls.length; i++) {
          for (let j = i + 1; j < hopperBalls.length; j++) {
            collideCapsules(hopperBalls[i], hopperBalls[j]);
          }
        }
        for (const ball of hopperBalls) containCapsule(ball);
      }
    }
    for (const { element, x, y, angle } of hopperBalls) {
      element.style.transform = `translate(${x - capsuleRadius}px, ${y - capsuleRadius}px) rotate(${angle}deg)`;
    }
    hopperFrame = requestAnimationFrame(frame);
  }
  hopperFrame = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(hopperFrame);
    for (const { element } of hopperBalls) element.style.removeProperty('transform');
  };
}
export function Gashapon({ result, spinning, onDraw }: {
  result?: { prize: Pick<Pending['prize'], 'tier' | 'name'> } | null;
  spinning: boolean;
  onDraw?: () => void;
}) {
  const hopper = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!spinning || !hopper.current) return;
    const balls = Array.from(hopper.current.querySelectorAll<HTMLElement>('.qr-gacha-ball'), (element, index) => {
      const [x, y, angle] = capsules[index];
      return { element, x, y, angle, vx: 0, vy: 0, spin: 0 };
    });
    return startHopperMotion(balls);
  }, [spinning]);
  const color = tiers.find(tier => tier.id === result?.prize.tier)?.color;
  return <div className="qr-gacha-scene">
    <span className="qr-gacha-spark qr-gacha-one" aria-hidden="true">✦</span>
    <span className="qr-gacha-spark qr-gacha-two" aria-hidden="true">✦</span>
    <span className="qr-gacha-spark qr-gacha-three" aria-hidden="true">✦</span>
    <div className={'qr-gacha-machine ' + (spinning ? 'qr-gacha-running' : result ? 'qr-gacha-open' : 'qr-gacha-idle')}>
      <div className="qr-gacha-hopper" ref={hopper} aria-hidden="true">{capsules.map(([x, y, angle], index) =>
        <span className="qr-gacha-ball" key={x} style={{ '--capsule-rest': 'translate(' + (x - capsuleRadius) + 'px,' + (y - capsuleRadius) + 'px) rotate(' + angle + 'deg)',
          '--ball': tiers.find(tier => tier.id === chamberTiers[index])?.color } as CSSProperties} />)}</div>
      <div className="qr-gacha-cap" aria-hidden="true" />
      <div className="qr-gacha-base" aria-hidden="true" />
      <div className="qr-gacha-chute" aria-hidden="true" />
      <button type="button" className="qr-gacha-knob" aria-label="转动扭蛋机旋钮" onClick={onDraw} disabled={!onDraw} />
      {(result || spinning) && <span className="qr-gacha-ball qr-gacha-drop" aria-hidden="true" style={{ '--ball': spinning ? undefined : color } as CSSProperties} />}
    </div>
    {result && !spinning && <div className="qr-gacha-drawn" role="status">
      <div className="qr-gacha-opened" style={{ '--prize-color': color } as CSSProperties} aria-hidden="true" />
      <strong>{result.prize.name}</strong>
    </div>}
  </div>;
}

const idleSymbols = ['cherry', 'bell', 'seven-blue'];
const movingSymbols = ['gift', 'bell', 'basketball', 'milk-tea', 'melon', 'block'];

const noPrizeSymbols = ['cherry', 'gift', 'melon'];
const reelDuration = (column: number) => 980 + column * 510;
const slotPayline = (symbol: string | undefined, hasResult: boolean) =>
  symbol ? [symbol, symbol, symbol] : hasResult ? noPrizeSymbols : idleSymbols;
export const slotAnimationDuration = reelDuration(2);

export function SlotMachine({ symbol, hasResult, spinning, onDraw }: {
  symbol?: string; hasResult: boolean; spinning: boolean; onDraw?: () => void;
}) {
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const prefix = useSlotArtPrefix();
  const settled = useRef(idleSymbols);
  const reels = useRef<HTMLDivElement>(null);
  const middle = slotPayline(symbol, hasResult);
  useLayoutEffect(() => {
    if (!spinning) {
      settled.current = slotPayline(symbol, hasResult);
      return;
    }
    const animations = Array.from(reels.current!.querySelectorAll('.qr-slot-reel-strip'), (strip, column) => {
      const travel = 12 + column * 5;
      return strip.animate(
        [{ transform: 'translateY(0)' }, { transform: 'translateY(' + (-100 * travel / (travel + 3)) + '%)' }],
        { duration: reelDuration(column), easing: 'cubic-bezier(.24,.55,.31,1)', fill: 'forwards' },
      );
    });
    return () => animations.forEach(animation => animation.cancel());
  }, [spinning, symbol, hasResult]);
  return <div className="qr-slot-showcase">
    <SlotArt prefix={prefix} />
    <div className={'qr-slot-cabinet' + (spinning ? ' qr-slot-spinning' : '')}>
      <div className="qr-slot-cabinet-top" aria-hidden="true" />
      <div className="qr-slot-cabinet-window" aria-hidden="true" data-match={symbol && !spinning ? '' : undefined} data-jackpot={symbol === 'seven-red' && !spinning ? '' : undefined}>
        <div className="qr-slot-reel-grid" ref={reels}>
          {middle.map((item, index) => {
            const travel = spinning ? 12 + index * 5 : 0;
            const symbols = Array.from({ length: travel + 3 }, (_, cell) => movingSymbols[(cell + index * 3) % movingSymbols.length]);
            symbols[1] = spinning ? settled.current[index] : item;
            symbols[travel + 1] = item;
            return <div key={index} className="qr-slot-reel">
              <div className="qr-slot-reel-strip">
                {symbols.map((value, cell) =>
                  <span key={cell} className="qr-slot-reel-cell"><SlotIcon symbol={value} prefix={prefix} /></span>)}
              </div>
            </div>;
          })}
        </div>
        <div className="qr-slot-payline" />
      </div>
      <div className="qr-slot-cabinet-fascia" aria-hidden="true"><span className="qr-slot-speaker" /><span className="qr-slot-prize-chute" /><span className="qr-slot-speaker" /></div>
      <button className="qr-slot-lever" aria-label="拉动老虎机摇杆" type="button" disabled={!onDraw}
        onClick={event => {
          if (!dragged.current || event.detail === 0) onDraw?.();
          dragged.current = false;
        }}
        onPointerDown={event => {
          dragged.current = false;
          dragStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={event => {
          dragged.current = dragStart.current !== null && event.clientY - dragStart.current > 16;
          if (dragged.current) onDraw?.();
          dragStart.current = null;
        }} onPointerCancel={() => { dragStart.current = null; }}>
        <span className="qr-slot-lever-arm" />
      </button>
    </div>
  </div>;
}
