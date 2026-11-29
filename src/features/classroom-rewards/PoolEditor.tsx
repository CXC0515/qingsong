import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Trash2 } from 'lucide-react';
import { GlassButton, GlassSurface } from '../../components/glass/Glass';
import { tiers, type Pool, type PoolPrize, type CataloguePrize } from '../../domain/classroomRewards';

import { SlotBindings } from './SlotBindings';

export function PoolEditor({ pool, catalogue, onChange, showWeights = false, showBindings }: {
  pool: Pool; catalogue: CataloguePrize[]; onChange: (pool: Pool) => void; showWeights?: boolean; showBindings: boolean;
}) {
  const weightId = useId();
  const [editingId, setEditingId] = useState<string | null>(null);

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
    {showWeights && <details className="qr-box qr-pool-disclosure"><summary>等级权重</summary>
      <div className="qr-weight-grid">{tiers.map(tier => {
        const id = weightId + '-' + tier.id;
        return <div className="qr-weight-field" key={tier.id}>
          <GlassSurface preset="button" className="qr-tier-label" data-tier={tier.id}>
            <label htmlFor={id}>{tier.label}</label>
          </GlassSurface>
          <input id={id} className="qr-input" type="number" min={0} max={1000} value={pool.weights[tier.id]}
            onChange={event => onChange({ ...pool, weights: { ...pool.weights, [tier.id]: Number(event.target.value) } })} />
        </div>;
      })}</div>
    </details>}
    <div className="qr-prize-list">
      {pool.prizes.map((prize, index) => {
        const expanded = !showWeights || editingId === prize.id || !prize.name;
        return <fieldset className="qr-box qr-prize-box" aria-label={prize.name || '未命名奖品'} key={prize.id}>
          <div className="qr-prize-row">
            {expanded ? <div className="qr-prize-fields">
              <label>奖品名称<input className="qr-input" value={prize.name} maxLength={120} onChange={event => replace(prize.id, { name: event.target.value })} /></label>
              <label>类型<select className="qr-input" value={prize.kind} onChange={event => replace(prize.id, { kind: event.target.value as CataloguePrize['kind'] })}><option value="physical">实物</option><option value="voucher">奖券</option></select></label>
              <label>等级<select className="qr-input" value={prize.tier} onChange={event => replace(prize.id, { tier: event.target.value as CataloguePrize['tier'] })}>{tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.label}</option>)}</select></label>
              <label>起始份数<input className="qr-input" type="number" min={0} max={10000} value={prize.quantity} onChange={event => replace(prize.id, { quantity: Number(event.target.value) })} /></label>
            </div> : <div className="qr-prize-summary">
              <span>{prize.name}</span>
              <small>{tiers.find(tier => tier.id === prize.tier)?.label}　{prize.quantity} 份</small>
            </div>}
            <div className="qr-prize-actions">
              {showWeights && prize.name && <GlassButton className="qr-prize-action" aria-label={expanded ? '收起编辑' : '编辑奖品'}
                title={expanded ? '收起编辑' : '编辑奖品'} onClick={() => setEditingId(expanded ? null : prize.id)}>
                {expanded ? <Check size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}
              </GlassButton>}
              <GlassButton className="qr-prize-action" aria-label="上移" title="上移" disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={16} aria-hidden="true" /></GlassButton>
              <GlassButton className="qr-prize-action" aria-label="下移" title="下移" disabled={index === pool.prizes.length - 1} onClick={() => move(index, 1)}><ArrowDown size={16} aria-hidden="true" /></GlassButton>
              <GlassButton className="qr-prize-action" aria-label="移除" title="移除" onClick={() => onChange({ ...pool, prizes: pool.prizes.filter(item => item.id !== prize.id),
                slotBindings: Object.fromEntries(Object.entries(pool.slotBindings).filter(([, id]) => id !== prize.id)) })}><Trash2 size={16} aria-hidden="true" /></GlassButton>
            </div>
          </div>
        </fieldset>;
      })}
    </div>
    <div className="qr-actions">
      {catalogue.length > 0 && <select className="qr-input qr-select" value="" aria-label="从奖品池添加" onChange={event => {
        const prize = catalogue.find(item => item.id === event.target.value);
        if (prize) onChange({ ...pool, prizes: [...pool.prizes, { ...prize, quantity: 1 }] });
      }}><option value="">从奖品池添加</option>{catalogue.filter(prize => !pool.prizes.some(item => item.id === prize.id)).map(prize => <option value={prize.id} key={prize.id}>{prize.name}</option>)}</select>}
      <GlassButton disabled={pool.prizes.length >= 150} onClick={() => {
        const id = crypto.randomUUID();
        setEditingId(id);
        onChange({ ...pool, prizes: [...pool.prizes, { id, name: '', kind: 'physical', tier: 'uncommon', quantity: 1 }] });
      }}>添加奖品</GlassButton>
    </div>
    {showBindings && (showWeights
      ? <details className="qr-box qr-pool-disclosure"><summary>老虎机图案</summary><SlotBindings pool={pool} onChange={onChange} /></details>
      : <SlotBindings pool={pool} onChange={onChange} />)}
  </div>;
}
