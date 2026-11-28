import { GlassButton } from '../../components/glass/Glass';
import { tiers, type Pool, type PoolPrize, type CataloguePrize } from '../../domain/classroomRewards';

import { SlotBindings } from './SlotBindings';

export function PoolEditor({ pool, catalogue, onChange, onSavePrize, showBindings }: {
  pool: Pool; catalogue: CataloguePrize[]; onChange: (pool: Pool) => void; onSavePrize?: (prize: CataloguePrize) => void; showBindings: boolean;
}) {
  function replace(id: string, changes: Partial<PoolPrize>) {
    const slotBindings = { ...pool.slotBindings };
    if (changes.tier && changes.tier !== 'gold' && slotBindings['seven-red'] === id) delete slotBindings['seven-red'];
    onChange({ ...pool, slotBindings, prizes: pool.prizes.map(prize => prize.id === id ? { ...prize, ...changes } : prize) });
  }
  function move(index: number, step: number) {
    const prizes = [...pool.prizes];
    [prizes[index], prizes[index + step]] = [prizes[index + step], prizes[index]];
    onChange({ ...pool, prizes });
  }
  return <div className="space-y-3">
    <div className="qr-fields">
      <label>每人最多中奖<input className="qr-input" type="number" min={1} max={20} value={pool.maxWins} onChange={event => onChange({ ...pool, maxWins: Number(event.target.value) })} /></label>
      <label>谢谢参与份数<input className="qr-input" type="number" min={0} max={10000} value={pool.thanks} onChange={event => onChange({ ...pool, thanks: Number(event.target.value) })} /></label>
    </div>
    {onSavePrize && <fieldset><legend className="text-sm font-semibold">等级权重</legend>
      <div className="qr-fields">{tiers.map(tier => <label key={tier.id}>{tier.label}<input className="qr-input" type="number" min={0} max={1000} value={pool.weights[tier.id]}
        onChange={event => onChange({ ...pool, weights: { ...pool.weights, [tier.id]: Number(event.target.value) } })} /></label>)}</div>
    </fieldset>}
    {pool.prizes.map((prize, index) => <fieldset className="qr-box space-y-2" key={prize.id}>
      <div className="qr-fields">
        <label>奖品名称<input className="qr-input" value={prize.name} maxLength={120} onChange={event => replace(prize.id, { name: event.target.value })} /></label>
        <label>类型<select className="qr-input" value={prize.kind} onChange={event => replace(prize.id, { kind: event.target.value as 'physical' | 'voucher' })}><option value="physical">实物</option><option value="voucher">奖券</option></select></label>
        <label>等级<select className="qr-input" value={prize.tier} onChange={event => replace(prize.id, { tier: event.target.value as CataloguePrize['tier'] })}>{tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.label}</option>)}</select></label>
        <label>起始份数<input className="qr-input" type="number" min={0} max={10000} value={prize.quantity} onChange={event => replace(prize.id, { quantity: Number(event.target.value) })} /></label>
      </div>
      <div className="qr-actions">
        <GlassButton disabled={index === 0} onClick={() => move(index, -1)}>上移</GlassButton>
        <GlassButton disabled={index === pool.prizes.length - 1} onClick={() => move(index, 1)}>下移</GlassButton>
        {onSavePrize && <GlassButton disabled={!prize.name.trim()} onClick={() => onSavePrize({ id: prize.id, name: prize.name, kind: prize.kind, tier: prize.tier })}>
          {catalogue.some(item => item.id === prize.id) ? '更新常用奖品' : '保存为常用奖品'}
        </GlassButton>}
        <GlassButton onClick={() => onChange({ ...pool, prizes: pool.prizes.filter(item => item.id !== prize.id),
          slotBindings: Object.fromEntries(Object.entries(pool.slotBindings).filter(([, id]) => id !== prize.id)) })}>移除</GlassButton>
      </div>
    </fieldset>)}
    <div className="qr-actions">
      {catalogue.length > 0 && <select className="qr-input qr-select" value="" aria-label="加入常用奖品" onChange={event => {
        const prize = catalogue.find(item => item.id === event.target.value);
        if (prize) onChange({ ...pool, prizes: [...pool.prizes, { ...prize, quantity: 1 }] });
      }}><option value="">加入常用奖品</option>{catalogue.filter(prize => !pool.prizes.some(item => item.id === prize.id)).map(prize => <option value={prize.id} key={prize.id}>{prize.name}</option>)}</select>}
      <GlassButton disabled={pool.prizes.length >= 150} onClick={() => onChange({ ...pool, prizes: [...pool.prizes,
        { id: crypto.randomUUID(), name: '', kind: 'physical', tier: 'uncommon', quantity: 1 }] })}>添加奖品</GlassButton>
    </div>
    {showBindings && <SlotBindings pool={pool} onChange={onChange} />}
  </div>;
}
