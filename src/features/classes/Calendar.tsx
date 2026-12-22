import { useState, useEffect } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton, GlassSegments } from '../../components/glass/Glass';
import { apiFetch } from '../../services/apiClient';
import type { SchoolClass } from '../../domain/types';
import { ArchivedForest } from '../growth/History';
import { isDemoRoute } from '../../demo/entry';

type Term = { id: string; name: string; year: number; half: number; start: string; end: string };
type Archive = { id: string; classId: string; className: string; name: string };
type Plan = {
  token: string;
  rows: {
    name: string;
    id: string;
    old: string;
    grade: string;
    count: number;
    state: string;
    expiring: number;
    pending: number;
  }[];
};
async function calendar<T>(input?: object): Promise<T> {
  const res = await apiFetch(
    '/api/academic-calendar',
    input ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) } : {},
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.message || '读取失败，请刷新后再试。');
  return data;
}
export const restoreClass = (restore: string) => calendar({ restore });
export function Calendar({
  classes,
  close,
  refresh,
  historyOnly = false,
}: {
  classes: SchoolClass[];
  close: () => void;
  refresh: () => void;
  historyOnly?: boolean;
}) {
  const active = classes.filter((c) => c.status === 'active');
  const [data, set] = useState<{ terms: Term[]; history: Archive[] }>(),
    [showHistory, toggle] = useState(historyOnly),
    [archive, view] = useState<Archive>();
  const [year, Y] = useState(new Date().getFullYear()),
    [half, H] = useState(2),
    [start, S] = useState(''),
    [end, E] = useState(''),
    [selected, select] = useState(active.map((c) => c.id)),
    [names, rename] = useState<Record<string, string>>({});
  const [plan, preview] = useState<Plan>(),
    [busy, lock] = useState(false),
    [error, fail] = useState(''),
    [op, operation] = useState('');
  useEffect(() => {
    if (isDemoRoute()) {
      fail('请使用教师账号管理学期。');
      return;
    }
    calendar<typeof data>()
      .then((result) => {
        set(result);
        const latest = result?.terms[0];
        if (latest) {
          Y(latest.year + (latest.half === 2 ? 1 : 0));
          H(latest.half === 1 ? 2 : 1);
        } else {
          const m = /^(\d{4}).*?(春|秋|上|下)/.exec(active[0]?.term ?? '');
          if (m) {
            const spring = ['春', '下'].includes(m[2]);
            Y(+m[1] + (m[2] === '下' ? 1 : 0));
            H(spring ? 1 : 2);
          }
        }
      })
      .catch(() => fail('校历读取失败，请关闭后重试。'));
  }, []);
  useEffect(() => {
    S(half === 1 ? year + '-09-01' : year + 1 + '-02-01');
    E(year + 1 + (half === 1 ? '-01-31' : '-07-15'));
  }, [half, year]);
  async function submit() {
    lock(true);
    fail('');
    try {
      const result = await calendar<Plan>({
        year,
        half,
        start,
        end,
        selected,
        names,
        ...(plan ? { operation: op, token: plan.token } : {}),
      });
      if (plan) {
        refresh();
        close();
      } else {
        preview(result);
        operation(crypto.randomUUID());
      }
    } catch (e) {
      fail(e instanceof Error && e.message.includes('未保存') ? e.message : '未确认保存结果，请重新打开学期管理核对。');
    } finally {
      lock(false);
    }
  }
  return (
    <ResponsiveDialog title={historyOnly ? '历届学期' : '学期管理'} busy={busy} onClose={close}>
      <div className="cal-form">
        {!historyOnly && (
          <GlassSegments<string>
            value={showHistory ? 'past' : 'new'}
            label="学期操作"
            options={[
              { value: 'new', label: '开启新学期' },
              { value: 'past', label: '历届学期' },
            ]}
            onChange={(v) => toggle(v === 'past')}
          />
        )}
        {error && <p role="alert">{error}</p>}
        {data &&
          (showHistory ? (
            <>
              {data.terms.map((t) => (
                <div key={t.id} className="cal-row">
                  <strong>{t.name}</strong>
                  <small>
                    {t.start} 至 {t.end}
                  </small>
                </div>
              ))}
              {!data.history.length && <p>还没有已封存的学期。</p>}
              {data.history.map((a) => (
                <GlassButton key={a.id} onClick={() => view(a)}>
                  {a.className ?? classes.find((c) => c.id === a.classId)?.name}　{a.name}
                </GlassButton>
              ))}
              {archive && (
                <ResponsiveDialog title="学期松林" onClose={() => view(undefined)}>
                  <ArchivedForest key={archive.id} cls={archive.classId} season={archive.id} />
                </ResponsiveDialog>
              )}
            </>
          ) : plan ? (
            <>
              <strong>
                {year}—{year + 1} 学年{half === 1 ? '上' : '下'}学期
              </strong>
              <p>
                {start} 至 {end}
              </p>
              {plan.rows.map((r) => (
                <div className="cal-row" key={r.id}>
                  <b>
                    {r.old}　{r.count} 人
                  </b>
                  <span>
                    {r.state === 'active'
                      ? r.name + '　' + r.grade
                      : r.state === 'graduated'
                        ? '毕业归档'
                        : '结束任教并归档'}
                  </span>
                  <small>
                    {r.expiring} 份电子权益到期　{r.pending} 件实物待领
                  </small>
                </div>
              ))}
              <p>确认后立即封存旧学期。新树从零开始，余额不结转，待领实物保留。归档班级恢复后也会重新种树。</p>
              <GlassButton
                disabled={busy}
                onClick={() => {
                  preview(undefined);
                  fail('');
                }}
              >
                返回调整
              </GlassButton>
              <GlassButton variant="primary" disabled={busy} onClick={submit}>
                确认交接
              </GlassButton>
            </>
          ) : (
            <>
              <label>
                学年开始年份
                <input type="number" min={2000} max={2200} value={year} onChange={(e) => Y(+e.target.value)} />
              </label>
              <GlassSegments<string>
                label="学期"
                value={String(half)}
                options={[
                  { value: '1', label: '上学期' },
                  { value: '2', label: '下学期' },
                ]}
                onChange={(v) => H(+v)}
              />
              <label>
                开学日期
                <input type="date" value={start} onChange={(e) => S(e.target.value)} />
              </label>
              <label>
                结束日期
                <input type="date" value={end} onChange={(e) => E(e.target.value)} />
              </label>
              <strong>继续任教的班级</strong>
              <p>未勾选的班级将归档，之后可恢复。</p>
              {active.map((c) => (
                <div className="cal-row" key={c.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(c.id)}
                      onChange={(e) =>
                        select(e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id))
                      }
                    />
                    {c.name}　{c.grade}
                  </label>
                  {selected.includes(c.id) && (
                    <input
                      aria-label={c.name + '新班名'}
                      placeholder="自动升班，也可填写新班名"
                      value={names[c.id] ?? ''}
                      onChange={(e) => {
                        const n = { ...names };
                        if (e.target.value) n[c.id] = e.target.value;
                        else delete n[c.id];
                        rename(n);
                      }}
                    />
                  )}
                </div>
              ))}
              <GlassButton variant="primary" disabled={busy} onClick={submit}>
                预览交接
              </GlassButton>
            </>
          ))}
      </div>
    </ResponsiveDialog>
  );
}
