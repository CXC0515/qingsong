import { useState } from 'react';
import { GlassButton, GlassSegments } from '../../components/glass/Glass';
import { defaultDeductions, caps, stages, type GrowthView, type Policy } from '../../domain/growth';
import type { Command } from '../../services/growthApi';
import { Pine, Cone } from './Trees';
import { GrowthSelect } from './Controls';

type Props = { v: GrowthView; save: (c: Command) => void; busy: boolean };
export function Settings(props: Props) {
  const [page, change] = useState('trees');
  return (
    <div className="gro-stack">
      <GlassSegments
        label="成长设置页面"
        value={page}
        options={[
          { value: 'trees', label: '松树成长' },
          { value: 'rules', label: '积分规则' },
          { value: 'tiers', label: '奖励档位' },
        ]}
        onChange={change}
      />
      <section className="gro-box gro-pad gro-stack" key={props.v.revision + page}>
        {page === 'rules' ? <Scoring {...props} /> : <Thresholds {...props} trees={page === 'trees'} />}
      </section>
    </div>
  );
}
function Thresholds({ v, save, busy, trees }: Props & { trees: boolean }) {
  const [edit, set] = useState(false);
  const [rules, update] = useState(v.rules);
  const values = trees ? rules.levels : rules.costs;
  const change = (i: number, n: number) =>
    update({ ...rules, [trees ? 'levels' : 'costs']: values.map((x, j) => (i === j ? n : x)) });
  const valid = values.every((n, i) => Number.isInteger(n) && n > (i ? values[i - 1] : trees ? -1 : 0) && n <= 99999);
  return (
    <form
      className="gro-stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (edit && valid) save({ type: 'settings', rules });
      }}
    >
      <div className="gro-line">
        <strong>{trees ? '成长阶段' : '松果档位'}</strong>
        {edit ? (
          <div className="gro-line">
            <GlassButton
              onClick={() => {
                update(v.rules);
                set(false);
              }}
            >
              取消
            </GlassButton>
            <GlassButton type="submit" variant="primary" disabled={busy || !valid}>
              保存
            </GlassButton>
          </div>
        ) : (
          <GlassButton key="edit" onClick={() => set(true)}>
            编辑
          </GlassButton>
        )}
      </div>
      <div className={trees ? 'gro-levels' : 'gro-levels gro-bands'}>
        {(trees ? stages : caps).map((label, i) => (
          <div key={label}>
            <div className="gro-sample">{trees ? <Pine stage={i} /> : <Cone tier={i} />}</div>
            <span>
              {label}
              {!trees && '松果'}
            </span>
            {edit && (!trees || i > 0) ? (
              <input
                type="number"
                required
                aria-label={label + '起始积分'}
                min={1}
                max={99999}
                value={values[i] || ''}
                onChange={(e) => change(i, +e.target.value)}
              />
            ) : (
              <b>
                {values[i]}
                {!trees && (i < 2 ? '–' + (values[i + 1] - 1) : '+')} 分
              </b>
            )}
          </div>
        ))}
      </div>
      {!valid && <small role="alert">各阶段的起始积分需依次递增。</small>}
      {trees && (
        <>
          <strong>快捷浇灌</strong>
          <div className="gro-presets">
            {[1, 2, 3, ...(rules.quick ?? [5, 10])].map((n, i) =>
              edit && i > 2 ? (
                <input
                  key={i}
                  aria-label={'自定义 ' + (i - 2)}
                  type="number"
                  min={1}
                  max={999}
                  required
                  value={n || ''}
                  onChange={(e) =>
                    update({
                      ...rules,
                      quick: (rules.quick ?? [5, 10]).map((x, j) => (i === j + 3 ? +e.target.value : x)),
                    })
                  }
                />
              ) : (
                <span key={i}>+{n}</span>
              ),
            )}
          </div>
          <strong>快捷扣分</strong>
          <div className="gro-presets gro-sub">
            {(rules.deductions ?? defaultDeductions).map((n, i) =>
              edit ? (
                <input
                  key={i}
                  aria-label={'扣分档位 ' + (i + 1)}
                  type="number"
                  required
                  min={1}
                  max={999}
                  value={n || ''}
                  onChange={(e) =>
                    update({
                      ...rules,
                      deductions: (rules.deductions ?? defaultDeductions).map((x, j) =>
                        i === j ? +e.target.value : x,
                      ),
                    })
                  }
                />
              ) : (
                <span key={i}>−{n}</span>
              ),
            )}
          </div>
        </>
      )}
    </form>
  );
}
function Scoring({ v, save, busy }: Props) {
  const [scope, select] = useState(v.independent ? 'class' : 'shared');
  const [policy, set] = useState<Policy>(v.policy!);
  const [key, expand] = useState('');
  const [sample, preview] = useState(10);
  const inherit = scope === 'shared' && v.independent;
  const patch = (id: string, data: Partial<Policy['items'][string]>) =>
    set({
      ...policy,
      items: { ...policy.items, [id]: { ...(policy.items[id] ?? { every: 1, points: 1, active: false }), ...data } },
    });
  return (
    <form
      className="gro-stack gro-policy"
      onSubmit={(e) => {
        e.preventDefault();
        save({ type: 'policy', scope: inherit ? 'inherit' : scope === 'class' ? 'class' : 'shared', policy });
      }}
    >
      <div className="gro-line">
        <GrowthSelect
          aria-label="计分范围"
          value={scope}
          onChange={(e) => {
            select(e.target.value);
            set(e.target.value === 'shared' ? v.shared! : v.policy!);
            expand('');
          }}
        >
          <option value="shared">教师通用规则</option>
          <option value="class">本班独立规则</option>
        </GrowthSelect>
        <GlassButton type="submit" variant="primary" disabled={busy}>
          {inherit ? '恢复通用规则' : '保存规则'}
        </GlassButton>
      </div>
      <fieldset disabled={inherit} className="gro-stack">
        <label className="gro-line">
          <strong>自动计分</strong>
          <input
            className="gro-switch"
            type="checkbox"
            role="switch"
            checked={policy.enabled}
            onChange={(e) => set({ ...policy, enabled: e.target.checked })}
          />
        </label>
        {['study', 'behavior'].map((category) => (
          <div key={category}>
            <div className="gro-rule-head">
              <strong>{category === 'study' ? '学业检查' : '课堂表现'}</strong>
              {category === 'study' && <small>首次检查达标计入次数，补测不计。</small>}
            </div>
            {v.projects
              .filter((p) => p.category === category && !v.hidden?.includes(p.key))
              .map((p) => {
                const item = policy.items[p.key];
                const open = key === p.key;
                return (
                  <div key={p.key} className="gro-rule">
                    <button type="button" aria-expanded={open} onClick={() => expand(open ? '' : p.key)}>
                      <span>{p.label}</span>
                      <span>
                        {item ? '每 ' + item.every + ' 次获得 ' + item.points + ' 分' : '设置换算'}　{open ? '−' : '＋'}
                      </span>
                    </button>
                    <input
                      type="checkbox"
                      role="switch"
                      className="gro-switch"
                      aria-label={p.label + '计分'}
                      checked={!!item?.active}
                      onChange={(e) => {
                        patch(p.key, { active: e.target.checked });
                        if (!item) expand(p.key);
                      }}
                    />
                    {open && (
                      <div className="gro-line gro-formula">
                        每{' '}
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          required
                          aria-label="累计次数"
                          value={(item?.every ?? 1) || ''}
                          onChange={(e) => patch(p.key, { every: +e.target.value, active: true })}
                        />{' '}
                        次获得{' '}
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          required
                          aria-label="获得积分"
                          value={(item?.points ?? 1) || ''}
                          onChange={(e) => patch(p.key, { points: +e.target.value, active: true })}
                        />{' '}
                        分
                        {item?.every > 0 && item.points > 0 && (
                          <details>
                            <summary>换算预览</summary>
                            <label>
                              累计{' '}
                              <input
                                aria-label="试算次数"
                                type="number"
                                min={0}
                                max={99999}
                                value={sample || ''}
                                onChange={(e) => preview(Math.max(0, Math.floor(+e.target.value)))}
                              />{' '}
                              次
                            </label>
                            获得 {Math.floor(sample / item.every) * item.points} 分，余 {sample % item.every} 次
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </fieldset>
    </form>
  );
}
