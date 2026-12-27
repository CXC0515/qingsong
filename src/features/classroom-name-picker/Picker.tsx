import { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize, Minimize, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { GlassButton } from '../../components/glass/Glass';
import { candidates, countCalls, currentWeight, pickBatch, restorePicker, type PickerState, type PickerStudent } from './model';
import { fireworkSound } from './audio';
import { launchFireworks, type FireworkType } from './fireworks';
import './picker.css';

const speeds = {
  fast: { label: '快', duration: 1200 },
  standard: { label: '标准', duration: 2232 },
  slow: { label: '慢', duration: 3500 },
} satisfies Record<PickerState['speed'], { label: string; duration: number }>;

interface Props {
  students: PickerStudent[];
  className: string;
  storageKey?: string;
  initial: PickerState;
  onDownload?: (state: PickerState) => Promise<void>;
}

export function Picker({ students, className, storageKey, initial, onDownload }: Props) {
  const [state, setState] = useState(() => storageKey ? restorePicker(storageKey, initial) : initial);
  const [pending, setPending] = useState<PickerStudent[] | null>(null);
  const [highlight, setHighlight] = useState<string>();
  const [notice, setNotice] = useState('');
  const [full, setFull] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const settingsForm = useRef<HTMLFormElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const stopFireworks = useRef<(() => void) | undefined>(undefined);
  const drawing = useRef(false);
  const latestState = useRef(state);
  const counts = useMemo(() => countCalls(state.batches), [state.batches]);
  const byId = useMemo(() => new Map(students.map(student => [student.id, student])), [students]);
  const duplicates = useMemo(() => {
    const names = new Map<string, number>();
    for (const student of students) names.set(student.name, (names.get(student.name) ?? 0) + 1);
    return names;
  }, [students]);
  const display = (student: PickerStudent) => (duplicates.get(student.name) ?? 0) > 1
    ? student.name + '（' + (student.studentNo || String(students.indexOf(student) + 1) + '号') + '）' : student.name;
  const eligible = candidates(students, state, counts);
  const excluded = new Set(state.excluded);
  const current = (state.batches.at(-1) ?? []).flatMap(id => {
    const student = byId.get(id);
    return student ? [student] : [];
  });
  const highlightedStudent = highlight === undefined ? undefined : byId.get(highlight);
  const locked = Boolean(pending) || downloading;
  function update(next: PickerState) {
    latestState.current = next;
    setState(next);
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { setNotice('浏览器无法保存进度，本轮仍可在当前页面继续。'); }
  }
  function enableAudio() {
    try {
      const context = audio.current ??= new AudioContext();
      return context.resume().then(() => context, () => null);
    } catch { return Promise.resolve(null); }
  }
  function reveal(winners: PickerStudent[]) {
    if (!drawing.current) return;
    drawing.current = false;
    setPending(null);
    setHighlight(undefined);
    const latest = latestState.current;
    update({ ...latest, batches: [...latest.batches, winners.map(student => student.id)].slice(-10000) });
    if (!latest.fireworks) return;
    const pop = (type?: FireworkType) => {
      if (latestState.current.sound && audio.current) fireworkSound(audio.current, type);
    };
    stopFireworks.current = canvas.current ? launchFireworks(canvas.current, pop) : undefined;
    if (!stopFireworks.current) pop();
  }
  useEffect(() => {
    if (!pending) return;
    const ratio = speeds[state.speed].duration / speeds.standard.duration;
    const timeline = Array.from({ length: 16 }, (_, index) => Math.round((42 + index * 13) * ratio));
    let step = 0;
    let timer = 0;
    const ids = new Set(eligible.map(({ student }) => student.id));
    const strip = wall.current;
    const tags = Array.from(strip?.querySelectorAll<HTMLElement>('[data-student-id]') ?? [])
      .filter(tag => ids.has(tag.dataset.studentId!));
    function visibleIds() {
      if (!strip) return [];
      const top = strip.getBoundingClientRect().top + strip.clientTop;
      const bottom = top + strip.clientHeight;
      return tags.filter(tag => {
        const rect = tag.getBoundingClientRect();
        return rect.top >= top && rect.bottom <= bottom;
      }).map(tag => tag.dataset.studentId!);
    }
    if (strip && tags.length && !visibleIds().length) {
      // Bring one eligible name into view before the animation if the visible rows have none.
      strip.scrollTop += tags[0].getBoundingClientRect().top - strip.getBoundingClientRect().top - strip.clientTop;
    }
    let previous: string | undefined;
    const run = () => {
      if (step === timeline.length) { reveal(pending); return; }
      const visible = visibleIds();
      const next = visible.filter(id => id !== previous);
      previous = next.length ? next[Math.floor(Math.random() * next.length)] : visible[0];
      setHighlight(previous);
      timer = window.setTimeout(run, timeline[step++]);
    };
    run();
    return () => window.clearTimeout(timer);
    // A draw locks its candidates and settings until the result is revealed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      stopFireworks.current?.();
      if (audio.current) void audio.current.close().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const strip = wall.current;
    if (!strip || !state.batches.length) return;
    const resultId = state.batches.at(-1)?.[0];
    const tag = Array.from(strip.querySelectorAll<HTMLElement>('[data-lit]'))
      .find(item => item.dataset.studentId === resultId);
    if (!tag) return;
    const rect = tag.getBoundingClientRect();
    const top = rect.top - strip.getBoundingClientRect().top - strip.clientTop;
    if (top < 0 || top + rect.height > strip.clientHeight) {
      strip.scrollTop += top - (strip.clientHeight - rect.height) / 2;
    }
  }, [state.batches]);

  function draw() {
    if (drawing.current || downloading || !eligible.length) return;
    drawing.current = true;
    if (state.sound && state.fireworks) void enableAudio();
    stopFireworks.current?.();
    setNotice('');
    const winners = pickBatch(eligible, state.count);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      reveal(winners);
    } else {
      setPending(winners);
    }
  }
  async function fullscreen() {
    setNotice('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch { setNotice('浏览器未允许投屏全屏，可使用浏览器的全屏功能。'); }
  }
  async function download() {
    if (!onDownload || drawing.current) return;
    setDownloading(true);
    setNotice('');
    try { await onDownload(state); }
    catch { setNotice('离线 HTML 下载失败，本轮配置仍保留。请稍后重试。'); }
    finally { setDownloading(false); }
  }

  function saveSettings(form: HTMLFormElement) {
    const fields = new FormData(form);
    const optionalWeight = (key: string) => {
      const value = fields.get(key);
      return value === '' || value === null ? undefined : Number(value);
    };
    const overrides = students.flatMap(student => {
      const fresh = optionalWeight('fresh:' + student.id);
      const seen = optionalWeight('seen:' + student.id);
      return fresh === undefined && seen === undefined ? [] : [[student.id, { fresh, seen }] as const];
    });
    update({
      ...state, excluded: students.filter(student => !fields.has('include:' + student.id)).map(student => student.id),
      weights: { fresh: Number(fields.get('fresh')), seen: Number(fields.get('seen')) },
      overrides: Object.fromEntries(overrides),
      count: Number(fields.get('count')), repeat: fields.has('repeat'),
    });
    settingsDialog.current?.close();
  }

  return <div className="cnp">
    <section ref={stage} className="cnp-stage" aria-label="点名舞台">
      <canvas ref={canvas} className="cnp-fireworks" aria-hidden="true" />
      <div className="cnp-stage-top">
        <span>{className}</span>
        <div className="cnp-actions">
          <select className="cnp-speed" aria-label="点名速度" value={state.speed} onChange={event => {
            update({ ...state, speed: event.currentTarget.value as PickerState['speed'] });
          }}>
            {Object.entries(speeds).map(([value, speed]) => <option key={value} value={value}>速度：{speed.label}</option>)}
          </select>
          <GlassButton aria-label="烟花特效" aria-pressed={state.fireworks} onClick={() => {
            if (state.fireworks) stopFireworks.current?.();
            else if (state.sound) void enableAudio();
            update({ ...state, fireworks: !state.fireworks });
          }}><Sparkles size={16} aria-hidden />{state.fireworks ? '烟花开' : '烟花关'}</GlassButton>
          <GlassButton aria-label={state.sound ? '静音' : '开启音效'} onClick={() => {
            if (!state.sound) void enableAudio();
            update({ ...state, sound: !state.sound });
          }}>{state.sound ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}</GlassButton>
          <GlassButton onClick={() => void fullscreen()}>{full ? <Minimize size={16} aria-hidden /> : <Maximize size={16} aria-hidden />}{full ? '退出全屏' : '投屏全屏'}</GlassButton>
        </div>
      </div>
      <div className="cnp-stage-body">
        <div className="cnp-result" data-many={!pending && current.length > 1 || undefined} data-drawing={Boolean(pending) || undefined} aria-hidden="true">
          {pending ? <span>{highlightedStudent ? display(highlightedStudent) : '正在点名'}</span> : current.length
            ? current.map(student => <span key={student.id}>{display(student)}</span>)
            : <span className="cnp-neutral-result">准备点名</span>}
        </div>
        <div className="cnp-announcement" aria-live="polite" aria-atomic="true">
          {!pending && (current.length ? current.map(display).join('、') : '准备点名')}
        </div>
        <div className="cnp-stage-actions">
          <GlassButton variant="primary" disabled={!pending && (!eligible.length || downloading)} onClick={() => pending ? reveal(pending) : draw()}>
            {pending ? '直接揭晓' : '开始点名'}
          </GlassButton>
          <span>{eligible.length} 人可点</span>
        </div>
        <div ref={wall} className="cnp-wall" aria-label="姓名墙">
          {students.filter(student => !excluded.has(student.id)).map(student => {
            const isLit = pending ? highlight === student.id : current.some(item => item.id === student.id);
            return <span key={student.id} data-student-id={student.id} data-lit={isLit || undefined}>{display(student)}</span>;
          })}
        </div>
      </div>
      {!eligible.length && <p className="cnp-hint">本轮暂无可点学生。请调整名单或权重，或开始新一轮。</p>}
      {notice && <p className="cnp-hint" role="status">{notice}</p>}
    </section>

    <div className="cnp-actions">
      <GlassButton disabled={locked} onClick={() => { settingsForm.current?.reset(); settingsDialog.current?.showModal(); }}>参与名单与权重</GlassButton>
      <GlassButton disabled={locked || !state.batches.length} onClick={() => resetDialog.current?.showModal()}>开始新一轮</GlassButton>
      {onDownload && <GlassButton disabled={locked} onClick={() => void download()}>{downloading ? '正在准备 HTML' : '下载离线 HTML'}</GlassButton>}
    </div>
    <details className="cnp-history">
      <summary>本轮记录（{state.batches.reduce((total, batch) => total + batch.length, 0)} 人次）</summary>
      <ol reversed>{state.batches.slice().reverse().map((batch, index) =>
        <li key={state.batches.length - index}>{batch.map(id => {
          const student = byId.get(id);
          return student ? display(student) : '已离开名单的学生';
        }).join('、')}</li>)}</ol>
    </details>

    <dialog ref={resetDialog} className="cnp-dialog" aria-label="开始新一轮">
      <h2>开始新一轮？</h2>
      <p>清空本轮点名记录和次数，保留名单与权重设置。</p>
      <div className="cnp-dialog-actions">
        <GlassButton onClick={() => resetDialog.current?.close()}>取消</GlassButton>
        <GlassButton variant="primary" onClick={() => {
          stopFireworks.current?.();
          setNotice('');
          update({ ...state, batches: [] });
          resetDialog.current?.close();
        }}>确认开始新一轮</GlassButton>
      </div>
    </dialog>
    <dialog ref={settingsDialog} className="cnp-dialog cnp-settings" aria-label="参与名单与权重">
      <form ref={settingsForm} key={JSON.stringify([state.excluded, state.weights, state.overrides, state.count, state.repeat])} onSubmit={event => {
        event.preventDefault();
        saveSettings(event.currentTarget);
      }}>
        <h2>参与名单与权重</h2>
        <div className="cnp-settings-fields">
          <label>每次点几人<input name="count" type="number" min={1} max={20} required defaultValue={state.count} /></label>
          <label>未点到权重<input name="fresh" type="number" min={0} max={100} required defaultValue={state.weights.fresh} /></label>
          <label>已点到权重<input name="seen" type="number" min={0} max={100} required defaultValue={state.weights.seen} /></label>
        </div>
        <div className="cnp-actions">
          <label className="cnp-check"><input name="repeat" type="checkbox" defaultChecked={state.repeat} /> 本轮允许重复</label>
          <GlassButton onClick={() => void enableAudio().then(context => {
            if (context) fireworkSound(context);
            else setNotice('浏览器未能播放音效，请检查音频权限。');
          })}>试听烟花</GlassButton>
        </div>
        <p className="cnp-hint">权重填 0 暂停抽取，个人权重留空沿用默认值。</p>
        <div className="cnp-roster">
          {students.map(student => {
            const custom = Object.hasOwn(state.overrides, student.id) ? state.overrides[student.id] : undefined;
            const calls = counts.get(student.id) ?? 0;
            const weight = excluded.has(student.id) || (!state.repeat && calls > 0) ? 0 : currentWeight(state, student.id, calls > 0);
            return <div key={student.id} className="cnp-roster-row">
              <label className="cnp-check"><input name={'include:' + student.id} type="checkbox" defaultChecked={!excluded.has(student.id)} /> <span>{display(student)}</span></label>
              <span className="cnp-current-weight">当前权重 {weight}　已点 {calls} 次</span>
              <label>未点到<input aria-label={display(student) + ' 未点到权重'} name={'fresh:' + student.id} type="number" min={0} max={100} placeholder="默认" defaultValue={custom?.fresh} /></label>
              <label>已点到<input aria-label={display(student) + ' 已点到权重'} name={'seen:' + student.id} type="number" min={0} max={100} placeholder="默认" defaultValue={custom?.seen} /></label>
            </div>;
          })}
        </div>
        <div className="cnp-dialog-actions">
          <GlassButton onClick={() => settingsDialog.current?.close()}>取消</GlassButton>
          <GlassButton variant="primary" type="submit">保存设置</GlassButton>
        </div>
      </form>
    </dialog>
  </div>;
}
