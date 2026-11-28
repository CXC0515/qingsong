import { slotSymbols, type Pool } from '../../domain/classroomRewards';
import { SlotArt, SlotIcon, useSlotArtPrefix } from './SlotIcon';

export function SlotBindings({ pool, onChange }: { pool: Pool; onChange: (pool: Pool) => void }) {
  const prefix = useSlotArtPrefix();
  return <fieldset>
    <legend className="text-sm font-semibold">老虎机图案配对</legend>
    <SlotArt prefix={prefix} />
    <div className="qr-fields qr-offline-fields">
      {Object.entries(slotSymbols).map(([symbol, label]) => {
        const assigned = pool.slotBindings[symbol] ?? '';
        const used = new Set(Object.values(pool.slotBindings).filter(id => id !== assigned));
        return <label key={symbol}><span className="qr-slot-label"><SlotIcon symbol={symbol} prefix={prefix} />{label}</span>
          <select className="qr-input" value={assigned} onChange={event => {
            const slotBindings = { ...pool.slotBindings };
            if (event.target.value) slotBindings[symbol] = event.target.value;
            else delete slotBindings[symbol];
            onChange({ ...pool, slotBindings });
          }}>
            <option value="">未配对</option>
            {pool.prizes.filter(prize => !used.has(prize.id) && (symbol !== 'seven-red' || prize.tier === 'gold'))
              .map(prize => <option key={prize.id} value={prize.id}>{prize.name || '未命名奖品'}</option>)}
          </select>
        </label>;
      })}
    </div>
  </fieldset>;
}
