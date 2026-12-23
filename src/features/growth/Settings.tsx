import { GrowthSelect } from './Controls';
import { useState } from 'react';
import { caps, stages, type GrowthView } from '../../domain/growth';
import type { Command } from '../../services/growthApi';
import { Cone, Pine } from './Trees';
export function Settings({ v, save }: { v: GrowthView; save: (c: Command) => void }) {
  const [rules, set] = useState(v.rules),
    [week, setWeek] = useState(10);
  const [event, setEvent] = useState('participation'),
    [count, setCount] = useState(10);
  const price = (rules.scores[event] || 0) * count;
  return (
    <form
      className="gro-box gro-pad gro-stack"
      onSubmit={(e) => {
        e.preventDefault();
        save({ type: 'settings', rules });
      }}
    >
      <div className="gro-line">
        <strong>成长节奏</strong>
        <label>
          预计每周获得 <input type="number" required min={1} value={week} onChange={(e) => setWeek(+e.target.value)} />{' '}
          分
        </label>
      </div>
      <div className="gro-stages">
        {rules.levels.map((x, i) => (
          <label key={i}>
            <div>
              <Pine stage={i} />
            </div>
            {stages[i]}
            <input
              type="number"
              required
              min={0}
              readOnly={!i}
              value={x}
              onChange={(e) => set({ ...rules, levels: rules.levels.map((n, j) => (i === j ? +e.target.value : n)) })}
            />
            <small>{i && week ? '第 ' + Math.ceil(x / week) + ' 周' : '开学'}</small>
          </label>
        ))}
      </div>
      <strong>快捷浇灌</strong>
      <div className="gro-line">
        {(rules.quick ?? [5, 10]).map((n, i) => (
          <label key={i}>
            自定义 {i + 1}{' '}
            <input
              type="number"
              required
              min={1}
              max={999}
              value={n || ''}
              onChange={(e) =>
                set({ ...rules, quick: (rules.quick ?? [5, 10]).map((x, j) => (i === j ? +e.target.value : x)) })
              }
            />{' '}
            分
          </label>
        ))}
      </div>
      <strong>单次积分</strong>
      <small>0 分表示不奖励。学业项目仅按首次达标计分，补测不计分。默写全对请使用单独的检查项目。</small>
      <div className="gro-columns">
        {v.projects.map((p) => (
          <label className="gro-line" key={p.key}>
            {p.label}
            <input
              aria-label={p.label}
              type="number"
              min={0}
              required
              value={rules.scores[p.key] ?? 0}
              onChange={(e) => set({ ...rules, scores: { ...rules.scores, [p.key]: +e.target.value } })}
            />
          </label>
        ))}
      </div>
      <strong>松果定价</strong>
      <div className="gro-line">
        <GrowthSelect aria-label="计分事件" value={event} onChange={(e) => setEvent(e.target.value)}>
          {v.projects.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </GrowthSelect>
        ×<input type="number" min={1} aria-label="次数" value={count} onChange={(e) => setCount(+e.target.value)} /> 次
        = {price} 分
      </div>
      <div className="gro-columns">
        {caps.map((cap, i) => (
          <label key={cap} className="gro-line">
            <Cone tier={i} />
            {cap}松果
            <input
              required
              min={1}
              type="number"
              value={rules.costs[i]}
              onChange={(e) => set({ ...rules, costs: rules.costs.map((x, j) => (i === j ? +e.target.value : x)) })}
            />
          </label>
        ))}
      </div>
      <strong>可兑换奖品</strong>
      <div className="gro-columns">
        {v.gifts.map((g) => (
          <label key={g.id} className="gro-line">
            {g.name}
            <GrowthSelect
              value={rules.offers[g.id] ?? -1}
              onChange={(e) => {
                const offers = { ...rules.offers };
                if (+e.target.value < 0) delete offers[g.id];
                else offers[g.id] = +e.target.value;
                set({ ...rules, offers });
              }}
            >
              <option value={-1}>不兑换</option>
              {caps.map((cap, i) => (
                <option key={i} value={i}>
                  {cap}松果 {rules.costs[i]} 分
                </option>
              ))}
            </GrowthSelect>
          </label>
        ))}
      </div>
      <button className="gro-primary">保存成长设置</button>
    </form>
  );
}
