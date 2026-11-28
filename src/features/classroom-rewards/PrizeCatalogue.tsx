import { useState } from 'react';
import { Gift, Plus, Ticket } from 'lucide-react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton, GlassSurface } from '../../components/glass/Glass';
import { tiers, type CataloguePrize } from '../../domain/classroomRewards';

export function PrizeCatalogue({ prizes, busy, error, onSave }: {
  prizes: CataloguePrize[];
  busy: boolean;
  error: string;
  onSave: (prize: CataloguePrize) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<CataloguePrize | null>(null);
  const [attempted, setAttempted] = useState(false);
  function edit(prize: CataloguePrize) {
    setAttempted(false);
    setDraft(prize);
  }

  return <section className="qr-box space-y-3">
    <div className="qr-list-row">
      <h2 className="font-semibold">预设奖品</h2>
      <GlassButton disabled={busy} onClick={() => edit({
        id: crypto.randomUUID(), name: '', kind: 'physical', tier: 'uncommon',
      })}><Plus size={16} aria-hidden="true" />新增预设奖品</GlassButton>
    </div>
    {!prizes.length && <p className="text-sm">还没有预设奖品。</p>}
    <ul className="qr-catalogue-tags">
      {prizes.map(prize => {
        const Icon = prize.kind === 'physical' ? Gift : Ticket;
        const kind = prize.kind === 'physical' ? '实物' : '奖券';
        const tier = tiers.find(item => item.id === prize.tier)?.label;
        return <li key={prize.id}>
          <GlassSurface preset="button" className="qr-tier-label qr-catalogue-tag" data-tier={prize.tier}>
            <button type="button" disabled={busy} aria-label={'编辑 ' + prize.name} title={kind + ' / ' + tier}
              onClick={() => edit(prize)}>
              <Icon size={16} aria-hidden="true" />
              <span>{prize.name}</span>
            </button>
          </GlassSurface>
        </li>;
      })}
    </ul>
    {draft && <ResponsiveDialog title={prizes.some(prize => prize.id === draft.id) ? '编辑预设奖品' : '新增预设奖品'}
      busy={busy} onClose={() => setDraft(null)}>
      <form className="space-y-3" onSubmit={async event => {
        event.preventDefault();
        const name = draft.name.trim();
        if (!name) return;
        setAttempted(true);
        if (await onSave({ ...draft, name })) setDraft(null);
      }}>
        <label className="block text-sm">奖品名称<input className="qr-input" value={draft.name} maxLength={120} required
          disabled={busy} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <div className="qr-fields">
          <label>类型<select className="qr-input" value={draft.kind} disabled={busy}
            onChange={event => setDraft({ ...draft, kind: event.target.value as CataloguePrize['kind'] })}>
            <option value="physical">实物</option><option value="voucher">奖券</option>
          </select></label>
          <label>等级<select className="qr-input" value={draft.tier} disabled={busy}
            onChange={event => setDraft({ ...draft, tier: event.target.value as CataloguePrize['tier'] })}>
            {tiers.map(tier => <option key={tier.id} value={tier.id}>{tier.label}</option>)}
          </select></label>
        </div>
        {attempted && error && <p role="alert" className="qr-message">{error}</p>}
        <GlassButton type="submit" variant="primary" disabled={busy || !draft.name.trim()}>保存预设奖品</GlassButton>
      </form>
    </ResponsiveDialog>}
  </section>;
}
