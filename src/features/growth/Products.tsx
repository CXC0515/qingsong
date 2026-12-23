import { useState, type ReactNode } from 'react';
import { GlassButton, GlassSegments } from '../../components/glass/Glass';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { caps, tierOf, type GrowthView, type Gift } from '../../domain/growth';
import type { Command } from '../../services/growthApi';
import { Cone } from './Trees';
import { GrowthSelect } from './Controls';
import { Box, Ticket, Gift as Present } from 'lucide-react';

type Action = 'product' | 'stock' | 'archive';
export function Products({ v, action }: { v: GrowthView; action: (type: Action | 'grant', gift?: Gift) => void }) {
  const [archived, show] = useState(false),
    [query, search] = useState('');
  const rows = v.gifts
    .filter((g) => g.archived === archived && g.name.includes(query.trim()))
    .sort((a, b) => Number(b.kind === 'ticket') - Number(a.kind === 'ticket'));
  return (
    <>
      <div className="gro-line">
        <GlassSegments
          label="奖品状态"
          value={archived ? 'past' : 'live'}
          options={[
            { value: 'live', label: '在用' },
            { value: 'past', label: '已归档' },
          ]}
          onChange={(k) => show(k === 'past')}
        />
        <input type="search" placeholder="搜索奖品" value={query} onChange={(e) => search(e.target.value)} />
        <GlassButton variant="primary" onClick={() => action('product')}>
          添加奖品
        </GlassButton>
      </div>
      <div className="gro-product gro-labels">
        <span>奖品</span>
        <span>兑换积分</span>
        <span>可用库存</span>
        <span>本班待兑奖</span>
        <span>操作</span>
      </div>
      {rows.map((g) => {
        const tier = tierOf(v.rules, g.price);
        const Icon = g.kind === 'ticket' ? Ticket : g.kind === 'physical' ? Box : Present;
        return (
          <div className="gro-product" key={g.id}>
            <div className="gro-product-name">
              <Icon size={21} />
              <div>
                {g.name}
                <small>
                  {g.scope ? '本班专属' : '跨班共享'}
                  {g.drawable ? '　可抽奖' : ''}
                </small>
              </div>
            </div>
            <span>
              {g.price ? (
                <>
                  {tier >= 0 && <Cone tier={tier} />}
                  {g.price} 分{tier < 0 && '（低于门槛）'}
                </>
              ) : (
                '不兑换'
              )}
            </span>
            <span>
              <small>库存</small>
              {g.kind !== 'physical' ? '不限' : g.stock ? g.stock + ' 件' : '缺货'}
            </span>
            <span>
              <small>待兑奖</small>
              {g.kind === 'ticket' ? '—' : v.orders.filter((o) => o.prize === g.id && !o.used && !o.expired).length}
            </span>
            <div className="gro-line">
              {!archived && (
                <>
                  <GlassButton disabled={g.kind === 'physical' && !g.stock} onClick={() => action('grant', g)}>
                    发放
                  </GlassButton>
                  {g.kind === 'physical' && <GlassButton onClick={() => action('stock', g)}>库存</GlassButton>}
                  <GlassButton onClick={() => action('product', g)}>编辑</GlassButton>
                </>
              )}
              {g.kind !== 'ticket' && (
                <GlassButton variant="ghost" onClick={() => action('archive', g)}>
                  {archived ? '恢复' : '归档'}
                </GlassButton>
              )}
            </div>
          </div>
        );
      })}
      {!rows.length && <p>{query ? '没有匹配的奖品' : archived ? '暂无已归档奖品' : '暂无奖品'}</p>}
    </>
  );
}
export function ProductDialog({
  mode,
  g,
  v,
  close,
  save,
  busy,
  alert,
}: {
  mode: Action;
  g?: Gift;
  v: GrowthView;
  close: () => void;
  save: (c: Command) => void;
  busy: boolean;
  alert: ReactNode;
}) {
  const [kind, setKind] = useState<Gift['kind']>(g?.kind ?? 'physical'),
    [amount, setAmount] = useState(mode === 'stock' ? 1 : 0),
    [direction, choose] = useState(1);
  const [price, setPrice] = useState(g?.price || v.rules.costs[0]),
    [exchange, enable] = useState(!g || !!g.price);
  const tier = tierOf(v.rules, price);
  const ticket = kind === 'ticket';
  const stock = mode === 'stock',
    archive = mode === 'archive';
  const after = (g?.stock ?? 0) + direction * amount;
  const submit = stock
    ? direction === 1
      ? '确认入库'
      : '确认出库'
    : archive
      ? g?.archived
        ? '恢复奖品'
        : '归档奖品'
      : '保存奖品';
  return (
    <ResponsiveDialog
      title={stock ? '调整库存' : archive ? submit : g ? '编辑奖品' : '添加奖品'}
      busy={busy}
      onClose={close}
    >
      <form
        className="growth gro-stack gro-editor"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (stock && g) save({ type: 'stock', id: g.id, expected: g.stock, amount: direction * amount });
          else if (archive && g) save({ type: 'archive', id: g.id, archived: !g.archived });
          else
            save({
              type: 'product',
              id: g?.id,
              name: ticket ? '抽奖机会' : String(data.get('name')).trim(),
              kind,
              amount,
              price: exchange ? price : 0,
              exclusive: data.has('exclusive'),
              drawable: data.has('drawable'),
            });
        }}
      >
        {alert}
        {archive ? (
          <p>
            {g?.name}
            {g?.archived ? '将恢复使用。' : '归档后不再参与兑换、发放和新抽奖，已获得的奖品仍可领取。'}
          </p>
        ) : stock ? (
          <div className="gro-stack gro-adjust">
            <strong>{g?.name}</strong>
            <GlassSegments
              label="库存操作"
              value={direction === 1 ? 'in' : 'out'}
              options={[
                { value: 'in', label: '入库' },
                { value: 'out', label: '出库' },
              ]}
              onChange={(k) => choose(k === 'in' ? 1 : -1)}
            />
            <div className="gro-line">
              <GlassButton aria-label="减少数量" disabled={amount <= 1} onClick={() => setAmount(amount - 1)}>
                −
              </GlassButton>
              <input
                aria-label="调整数量"
                required
                type="number"
                min={1}
                max={99999}
                value={amount || ''}
                onChange={(e) => setAmount(+e.target.value)}
              />
              <GlassButton aria-label="增加数量" onClick={() => setAmount(amount + 1)}>
                ＋
              </GlassButton>
            </div>
            <div>
              当前 {g?.stock} 件　→　{after < 0 ? '库存不足' : '调整后 ' + after + ' 件'}
            </div>
          </div>
        ) : (
          <>
            {ticket ? (
              <strong>抽奖机会</strong>
            ) : (
              <>
                <label>
                  奖品名称
                  <input name="name" required maxLength={120} defaultValue={g?.name} />
                </label>
                {!g && (
                  <GlassSegments
                    label="奖品类型"
                    value={kind}
                    options={[
                      { value: 'physical', label: '实物' },
                      { value: 'voucher', label: '电子奖券' },
                    ]}
                    onChange={setKind}
                  />
                )}
                {!g && kind === 'physical' && (
                  <label>
                    初始库存
                    <input
                      type="number"
                      min={0}
                      max={99999}
                      required
                      value={amount}
                      onChange={(e) => setAmount(+e.target.value)}
                    />
                  </label>
                )}
                <label>
                  仅限本班
                  <input
                    type="checkbox"
                    role="switch"
                    className="gro-switch"
                    name="exclusive"
                    defaultChecked={!!g?.scope}
                  />
                </label>
                <label>
                  参与抽奖
                  <input
                    type="checkbox"
                    role="switch"
                    className="gro-switch"
                    name="drawable"
                    defaultChecked={g?.drawable ?? true}
                  />
                </label>
                <label>
                  允许积分兑换
                  <input
                    type="checkbox"
                    role="switch"
                    className="gro-switch"
                    checked={exchange}
                    onChange={(e) => enable(e.target.checked)}
                  />
                </label>
              </>
            )}
            {exchange && (
              <div className="gro-line">
                <label>
                  兑换积分
                  <input
                    type="number"
                    min={v.rules.costs[0]}
                    max={99999}
                    required
                    value={price || ''}
                    onChange={(e) => setPrice(+e.target.value)}
                  />
                </label>
                <GrowthSelect
                  aria-label="松果档位"
                  value={tier}
                  onChange={(e) => setPrice(v.rules.costs[+e.target.value])}
                >
                  {tier < 0 && <option value={-1}>未达到普通档</option>}
                  {caps.map((c, i) => (
                    <option key={c} value={i}>
                      {c}松果
                    </option>
                  ))}
                </GrowthSelect>
              </div>
            )}
          </>
        )}
        <div className="gro-actions">
          <GlassButton onClick={close}>取消</GlassButton>
          <GlassButton variant="primary" type="submit" disabled={busy || (stock && after < 0)}>
            {submit}
          </GlassButton>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
