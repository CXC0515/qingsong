import { useState, type ReactNode } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
import type { Gift, GrowthView } from '../../domain/growth';
import type { Command } from '../../services/growthApi';

export function GroupAward({
  view,
  gift,
  close,
  save,
  busy,
  blocked,
  alert,
}: {
  view: GrowthView;
  gift?: Gift;
  close: () => void;
  save: (command: Command) => void;
  busy: boolean;
  blocked: boolean;
  alert: ReactNode;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [amount, setAmount] = useState(1);
  const [query, search] = useState('');
  const [reason, describe] = useState('');
  const visible = view.students.filter((s) => (s.number + s.name).includes(query.trim()));
  const count = ids.length * amount;
  const over = gift?.kind === 'physical' && count > gift.stock;
  const unit = gift ? (gift.kind === 'ticket' ? '次' : '份') : '分';
  const valid = Number.isInteger(amount) && amount > 0 && amount <= (gift ? 20 : 99999);
  const toggle = (id: string) => setIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  return (
    <ResponsiveDialog
      wide
      title={gift ? '发放' + gift.name : '批量浇灌'}
      onClose={close}
      busy={busy}
      footer={
        <div className="growth gro-group-footer">
          <div className="gro-line gro-amount">
            <label>
              每人{' '}
              <input
                type="number"
                min={1}
                max={gift ? 20 : 99999}
                value={amount || ''}
                onChange={(e) => setAmount(+e.target.value)}
              />{' '}
              {unit}
            </label>
            {!gift && (
              <div className="gro-line">
                {[1, 2, 3, ...(view.rules.quick ?? [5, 10])].map((n, i) => (
                  <GlassButton key={i} variant={amount === n ? 'primary' : 'secondary'} onClick={() => setAmount(n)}>
                    +{n}
                  </GlassButton>
                ))}
              </div>
            )}
          </div>
          {!valid && <small>请输入 1 到 {gift ? 20 : 99999} 之间的整数</small>}
          {alert}
          <div className="gro-line">
            <span>
              已选 {ids.length} 人{valid && gift ? '，共 ' + count + ' ' + unit : ''}
              {over && <small role="alert">库存仅剩 {gift.stock} 件</small>}
            </span>
            <GlassButton
              variant="primary"
              disabled={blocked || busy || !ids.length || !valid || over}
              onClick={() =>
                save(
                  gift
                    ? { type: 'grant', ids, id: gift.id, amount, reason }
                    : { type: 'water', ids, amount, reason: reason.trim() || '教师浇灌' },
                )
              }
            >
              {gift ? '确认发放' : '确认浇灌'}
            </GlassButton>
          </div>
        </div>
      }
    >
      <div className="growth gro-group">
        <div className="gro-line">
          <input type="search" placeholder="学号或姓名" value={query} onChange={(e) => search(e.target.value)} />
          <div className="gro-line">
            <GlassButton onClick={() => setIds([...new Set([...ids, ...visible.map((s) => s.id)])])}>
              {query ? '全选结果' : '全选'}
            </GlassButton>
            <GlassButton
              onClick={() =>
                setIds(view.students.filter((s) => visible.includes(s) !== ids.includes(s.id)).map((s) => s.id))
              }
            >
              {query ? '反选结果' : '反选'}
            </GlassButton>
            <GlassButton onClick={() => setIds([])} disabled={!ids.length}>
              清空
            </GlassButton>
          </div>
        </div>
        <div className="gro-people">
          {visible.map((s) => (
            <button type="button" key={s.id} aria-pressed={ids.includes(s.id)} onClick={() => toggle(s.id)}>
              {s.number} {s.name}
            </button>
          ))}
          {!visible.length && <span>未找到学生</span>}
        </div>
        <input placeholder="原因（选填）" maxLength={120} value={reason} onChange={(e) => describe(e.target.value)} />
      </div>
    </ResponsiveDialog>
  );
}
