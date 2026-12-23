import { frames } from '../../domain/growthFrames';
import { useState, useEffect, useMemo } from 'react';
import ResponsiveDialog from '../../components/ResponsiveDialog';

import { type GrowthView, stageOf, stages } from '../../domain/growth';
import { Forest, Pine } from './Trees';
import { readGrowth } from '../../services/growthApi';
import { GrowthSelect } from './Controls';

const day = (time: string) => new Date(Date.parse(time) + 28800000).toISOString().slice(0, 10);
export function Timeline({ v, id, overview = false }: { v: GrowthView; id: string; overview?: boolean }) {
  const [previous, view] = useState<{ season: string; cls: string }>();
  const rows = overview ? v.trees?.filter((t) => t.student === id && t.season !== v.season) : [];
  const points = useMemo(() => frames(v, id), [v, id]);
  const reached: string[] = [];
  for (const frame of points) {
    const pupil = frame.students[0];
    if (!pupil) continue;
    const stage = stageOf(frame.rules, pupil.total);
    for (let i = 0; i <= stage; i++) reached[i] ??= day(frame.date);
  }
  return (
    <section className="gro-box gro-pad gro-stack">
      {!!rows?.length && (
        <>
          <strong>历学期松树</strong>
          <div className="cal-track">
            {rows.map((t) => (
              <button key={t.season} onClick={() => view(t)}>
                <div className="relative h-20">
                  <Pine stage={t.stage} />
                </div>
                {t.name}
                <small>累计 {t.total} 分</small>
              </button>
            ))}
          </div>
        </>
      )}
      {previous && (
        <ResponsiveDialog title="个人成长历史" onClose={() => view(undefined)}>
          <ArchivedForest cls={previous.cls} season={previous.season} pupil={id} />
        </ResponsiveDialog>
      )}
      <strong>成长时间轴</strong>
      <div className="cal-track">
        {!!points.length &&
          stages.map((label, i) => (
            <div key={label} className={reached[i] ? '' : 'gro-future'}>
              <div className="relative h-20">
                <Pine stage={i} />
              </div>
              {label}
              <small>{reached[i] ?? '未达成'}</small>
            </div>
          ))}
        {!points.length && <small>暂无完整阶段记录</small>}
      </div>
    </section>
  );
}
export function ArchivedForest({ cls, season, pupil }: { cls: string; season: string; pupil?: string }) {
  const [v, set] = useState<GrowthView>(),
    [error, fail] = useState(false),
    [id, select] = useState(pupil ?? '');
  useEffect(() => {
    let alive = true;
    readGrowth(cls, season)
      .then((v) => {
        if (alive) set(v);
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
    };
  }, [cls, season]);
  if (!v) return <p>{error ? '未能加载学期历史，原记录未更改，请重新打开。' : '正在读取历史…'}</p>;
  return (
    <div className="growth">
      <strong>
        {v.className}　{v.name}
      </strong>
      {!pupil && <Forest view={v} selected={id} pick={select} project={false} />}
      <GrowthSelect aria-label="查看个人历史" value={id} onChange={(e) => select(e.target.value)}>
        <option value="">查看个人成长</option>
        {v.students.map((p) => (
          <option key={p.id} value={p.id}>
            {p.number}　{p.name}
          </option>
        ))}
      </GrowthSelect>
      {id && (
        <>
          <Timeline v={v} id={id} />
          <details>
            <summary>浇灌和兑换明细</summary>
            {v.entries
              .filter((e) => e.student === id)
              .map((e) => (
                <p key={e.id}>
                  {day(e.created)}　{e.label}　{e.amount} 分
                </p>
              ))}
          </details>
        </>
      )}
      {!!v.tasks?.length && (
        <details>
          <summary>学期任务</summary>
          {v.tasks.map((t, i) => (
            <p key={i}>
              {t.date}　{t.title}
            </p>
          ))}
        </details>
      )}
      {id &&
        v.scores
          ?.filter((x) => x.id === id)
          .map((h, i) => (
            <p key={i}>
              {h.date}　{h.title}　{h.score}/{h.fullScore}
            </p>
          ))}
      {!!v.departures?.length && (
        <details>
          <summary>离班记录</summary>
          {v.departures.map((d, i) => (
            <p key={i}>
              {d.name}　{day(d.created)}　累计 {d.total} 分
            </p>
          ))}
        </details>
      )}
      {!!v.schedule?.length && (
        <details>
          <summary>当期课表</summary>
          {v.schedule.map((s, i) => (
            <p key={i}>
              星期{s.day}　第{s.period}节　{s.title}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
