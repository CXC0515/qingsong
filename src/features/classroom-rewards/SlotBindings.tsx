import { slotSymbols, type Pool } from '../../domain/classroomRewards';

export function SlotBindings({ pool, onChange }: { pool: Pool; onChange: (pool: Pool) => void }) {
  return <fieldset>
    <legend>老虎机图案</legend>
    <div className="qr-fields qr-offline-fields">
      {Object.entries(slotSymbols).map(([symbol, label]) => {
        const assigned = pool.slotBindings[symbol] ?? '';
        const used = new Set(Object.values(pool.slotBindings).filter(id => id !== assigned));
        return <label key={symbol}>{label}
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
