import { useState } from 'react';
import { GlassButton } from '../../components/glass/Glass';
import { tiers, type CataloguePrize } from '../../domain/classroomRewards';

export function PrizeCatalogue({ prizes, busy, onSave }: {
  prizes: CataloguePrize[];
  busy: boolean;
  onSave: (prize: CataloguePrize) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<CataloguePrize | null>(null);
  return <section className="qr-box space-y-3">
    <div className="qr-list-row">
      <h2 className="font-semibold">预设奖品</h2>
      <GlassButton disabled={busy} onClick={() => setDraft({
        id: crypto.randomUUID(), name: '', kind: 'physical', tier: 'uncommon',
      })}>新增预设奖品</GlassButton>
    </div>
    {draft && <form className="space-y-2" onSubmit={async event => {
      event.preventDefault();
      const name = draft.name.trim();
      if (name && await onSave({ ...draft, name })) setDraft(null);
    }}>
      <div className="qr-fields">
        <label>奖品名称<input className="qr-input" value={draft.name} maxLength={120} required
          disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>类型<select className="qr-input" value={draft.kind} disabled={busy}
          onChange={event => setDraft({ ...draft, kind: event.target.value as CataloguePrize['kind'] })}>
          <option value="physical">实物</option><option value="voucher">奖券</option>
        </select></label>
        <label>等级<select className="qr-input" value={draft.tier} disabled={busy}
          onChange={event => setDraft({ ...draft, tier: event.target.value as CataloguePrize['tier'] })}>
          {tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.label}</option>)}
        </select></label>
      </div>
      <div className="qr-actions">
        <GlassButton type="submit" variant="primary" disabled={busy || !draft.name.trim()}>保存预设奖品</GlassButton>
        <GlassButton disabled={busy} onClick={() => setDraft(null)}>关闭编辑</GlassButton>
      </div>
    </form>}
    {!prizes.length && !draft && <p className="text-sm">还没有预设奖品。</p>}
    <ul className="space-y-2">
      {prizes.map(prize => <li className="qr-box qr-list-row" key={prize.id}>
        <span><strong className="block">{prize.name}</strong>
          <span className="text-sm">{prize.kind === 'physical' ? '实物' : '奖券'}　{tiers.find(tier => tier.id === prize.tier)?.label}</span>
        </span>
        <GlassButton disabled={busy} aria-label={'编辑 ' + prize.name} onClick={() => setDraft(prize)}>编辑</GlassButton>
      </li>)}
    </ul>
  </section>;
}
