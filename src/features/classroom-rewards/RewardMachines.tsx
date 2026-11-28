import { useRef, type CSSProperties } from 'react';
import { tiers, type Pending } from '../../domain/classroomRewards';
import { slotArt } from './slotArt';

const capsules = [
  [14, 119, -23], [49, 130, 12], [84, 120, 32], [124, 130, -15],
  [165, 115, 40], [60, 92, 42], [106, 87, -21], [142, 91, 22], [93, 49, -18],
];
export function Gashapon({ result, spinning, onDraw }: { result?: { prize: Pick<Pending['prize'], 'tier'> } | null; spinning: boolean; onDraw?: () => void }) {
  const color = tiers.find(tier => tier.id === result?.prize.tier)?.color;
  return <div className="qr-gacha-frame">
    <div className={'qr-gacha-machine' + (spinning ? ' qr-gacha-running' : '') + (result && !spinning ? ' qr-gacha-open' : '')}>
      <div className="qr-gacha-hopper" aria-hidden="true">{capsules.map(([x, y, angle], index) =>
        <span className="qr-gacha-ball" key={x} style={{ left: x, top: y, '--ball': tiers[index % tiers.length].color,
          '--tilt': angle + 'deg' } as CSSProperties} />)}</div>
      <div className="qr-gacha-cap" aria-hidden="true" />
      <div className="qr-gacha-base" aria-hidden="true" />
      <div className="qr-gacha-chute" aria-hidden="true" />
      {onDraw ? <button type="button" className="qr-gacha-knob" aria-label="转动扭蛋机旋钮" onClick={onDraw} />
        : <span className="qr-gacha-knob" aria-hidden="true" />}
      {result && <span className="qr-gacha-ball qr-gacha-drop" aria-hidden="true" style={{ '--ball': color } as CSSProperties} />}
    </div>
  </div>;
}

const idleSymbols = ['star', 'cherry', 'seven-blue'];
const movingSymbols = ['gift', 'bell', 'basketball', 'milk-tea', 'melon', 'block'];

export function SlotMachine({ symbol, spinning, onDraw }: { symbol?: string; spinning: boolean; onDraw?: () => void }) {
  const dragStart = useRef<number | null>(null);
  const middle = symbol ? [symbol, symbol, symbol] : idleSymbols;
  const tile = (value: string) => <svg viewBox="0 0 64 64" aria-hidden="true"><use href={'#slot-art-' + value} /></svg>;
  return <div className="qr-slot-frame">
    <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: slotArt }} />
    <div className={'qr-slot-cabinet' + (spinning ? ' qr-slot-spinning' : '')}>
      <div className="qr-slot-top" aria-hidden="true">★　★　★</div>
      <div className="qr-slot-window">
        {middle.map((item, index) => <div key={index} className="qr-slot-reel" style={{ '--column': index } as CSSProperties}>
          <div className="qr-slot-strip">
            {tile(movingSymbols[index])}{tile(item)}{tile(movingSymbols[index + 3])}
            {tile(movingSymbols[(index + 1) % movingSymbols.length])}{tile(item)}{tile(movingSymbols[index + 3])}
          </div>
        </div>)}
      </div>
      <div className="qr-slot-fascia" aria-hidden="true"><span /><b /><span /></div>
      {onDraw ? <button className="qr-slot-lever" aria-label="拉动老虎机摇杆" type="button" onClick={onDraw}
        onPointerDown={event => { dragStart.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerUp={event => {
          if (dragStart.current !== null && Math.abs(event.clientY - dragStart.current) > 16) onDraw();
          dragStart.current = null;
        }} onPointerCancel={() => { dragStart.current = null; }} />
        : <span className="qr-slot-lever" aria-hidden="true" />}
    </div>
  </div>;
}
