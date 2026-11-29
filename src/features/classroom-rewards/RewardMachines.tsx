import { useRef, type CSSProperties } from 'react';
import { tiers, type Pending } from '../../domain/classroomRewards';
import { SlotArt, SlotIcon, useSlotArtPrefix } from './SlotIcon';

const capsules = [
  [23, 173, -23], [65, 173, 13], [107, 173, -35], [149, 173, 21], [191, 173, 31],
  [44, 138, 15], [86, 138, -19], [128, 138, 28], [170, 138, -12],
];
const chamberTiers = ['uncommon', 'rare', 'precious', 'common', 'rare', 'uncommon', 'gold', 'common', 'epic'];

export function Gashapon({ result, spinning, onDraw }: {
  result?: { prize: Pick<Pending['prize'], 'tier' | 'name'> } | null;
  spinning: boolean;
  onDraw?: () => void;
}) {
  const color = tiers.find(tier => tier.id === result?.prize.tier)?.color;
  return <div className="qr-gacha-scene">
    <span className="qr-gacha-spark qr-gacha-one" aria-hidden="true">✦</span>
    <span className="qr-gacha-spark qr-gacha-two" aria-hidden="true">✦</span>
    <span className="qr-gacha-spark qr-gacha-three" aria-hidden="true">✦</span>
    <div className={'qr-gacha-machine ' + (spinning ? 'qr-gacha-running' : result ? 'qr-gacha-open' : 'qr-gacha-idle')}>
      <div className="qr-gacha-hopper" aria-hidden="true">{capsules.map(([x, y, angle], index) =>
        <span className="qr-gacha-ball" key={x} style={{ left: x - 19, top: y - 19,
          '--ball': tiers.find(tier => tier.id === chamberTiers[index])?.color, '--tilt': angle + 'deg' } as CSSProperties} />)}</div>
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

export function SlotMachine({ symbol, spinning, onDraw }: { symbol?: string; spinning: boolean; onDraw?: () => void }) {
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const prefix = useSlotArtPrefix();
  const middle = symbol ? [symbol, symbol, symbol] : idleSymbols;
  return <div className="qr-slot-showcase">
    <SlotArt prefix={prefix} />
    <div className={'qr-slot-cabinet' + (spinning ? ' qr-slot-spinning' : '')}>
      <div className="qr-slot-cabinet-top" aria-hidden="true" />
      <div className="qr-slot-cabinet-window" aria-hidden="true" data-match={symbol && !spinning ? '' : undefined} data-jackpot={symbol === 'seven-red' && !spinning ? '' : undefined}>
        <div className="qr-slot-reel-grid">
          {middle.map((item, index) => <div key={index} className="qr-slot-reel" style={{ '--column': index } as CSSProperties}>
            <div className="qr-slot-reel-strip">
              {[movingSymbols[index], item, ...movingSymbols, movingSymbols[index + 3]].map((value, cell) =>
                <span key={cell} className="qr-slot-reel-cell"><SlotIcon symbol={value} prefix={prefix} /></span>)}
            </div>
          </div>)}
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
