import { useState } from 'react';
import { ArrowLeft, Maximize } from 'lucide-react';
import { Picker } from '../features/classroom-name-picker/Picker';
import { initialPickerState } from '../features/classroom-name-picker/model';
import { names, parseList, type Tool } from './registry';
import { RewardStage } from '../features/classroom-rewards/RewardStage';
import {
  defaultPool,
  distribution,
  settleRound,
  slotSymbols,
  tiers,
  type Activity,
  type Pending,
  type Round,
} from '../domain/classroomRewards';
import '../components/glass/runtime/liquid-glass.css';

const examples = ['小宇', '小雨', '安安', '乐乐', '晨晨', '宁宁', '阳阳', '小满'];
const prizes = ['星星贴纸', '惊喜礼物', '自选座位', '优先选择', '故事时间', '自由阅读'];
type GameTool = Exclude<Tool, 'picker'>;

export default function Play({ tool }: { tool: Tool }) {
  const picker = tool === 'picker';
  const [text, setText] = useState('');
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(true);
  const rows = parseList(text);
  const max = picker ? 2000 : tool === 'lucky' ? Object.keys(slotSymbols).length : 40;
  const invalid = rows.length > max || rows.some((s) => s.length > (picker ? 200 : 40));
  return (
    <main className="pt-page">
      <header>
        <a href="/">
          <ArrowLeft size={18} />
          工具箱
        </a>
        <h1>{names[tool]}</h1>
        {playing ? <button onClick={() => setPlaying(false)}>重新设置</button> : <span />}
      </header>
      {!playing ? (
        <section className="pt-form">
          <div>
            <label htmlFor="items">
              {picker ? '参与名单' : '选项'}　{rows.length}
            </label>
            <button onClick={() => setText(rows.length ? '' : (picker ? examples : prizes).join('\n'))}>
              {rows.length ? '清空' : '填入示例'}
            </button>
          </div>
          <textarea
            id="items"
            value={text}
            maxLength={60000}
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
            placeholder={picker ? '每行一个名字，可直接粘贴 Excel 名单' : '每行一个选项，可用逗号分隔'}
          />
          {invalid && (
            <p role="alert">
              最多 {max} 项，每项不超过 {picker ? 200 : 40} 字
            </p>
          )}
          <div>
            <label>
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} /> 允许重复
            </label>
            <button className="pt-primary" disabled={!rows.length || invalid} onClick={() => setPlaying(true)}>
              {picker ? '进入点名' : '开始抽取'}
            </button>
          </div>
        </section>
      ) : tool === 'picker' ? (
        <Picker
          students={rows.map((name, i) => ({ name, id: String(i + 1), studentNo: String(i + 1) }))}
          className="随机点名"
          initial={{ ...initialPickerState(), repeat }}
        />
      ) : (
        <Draw tool={tool} repeat={repeat} rows={rows} />
      )}
    </main>
  );
}

function Draw({ tool, repeat, rows }: { tool: GameTool; repeat: boolean; rows: string[] }) {
  const [id] = useState(() => crypto.randomUUID());
  const [weights, setWeights] = useState(rows.map(() => 1));
  const [rounds, setRounds] = useState<Round[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const game = tool === 'lucky' ? 'slot' : tool === 'gacha' ? 'gashapon' : 'wheel';
  const pool = defaultPool();
  // Use one stock unit per unit of weight. Recompute from the original options on every round.
  pool.prizes = rows.map((name, i) => ({
    id: String(i),
    name,
    tier: tiers[i % tiers.length].id,
    kind: 'physical',
    quantity: !repeat && rounds.some((r) => r.prize.id === String(i)) ? 0 : weights[i],
  }));
  for (const tier of tiers)
    pool.weights[tier.id] = pool.prizes.filter((p) => p.tier === tier.id).reduce((n, p) => n + p.quantity, 0);
  const symbols = Object.keys(slotSymbols) as (keyof typeof slotSymbols)[];
  pool.slotBindings = Object.fromEntries(symbols.slice(0, rows.length).map((s, i) => [s, String(i)]));
  const activity: Activity = {
    id,
    name: names[tool],
    date: '',
    game,
    pool,
    passes: 1,
    source: 'offline',
    classId: '',
    className: '',
    reason: '',
    kitId: null,
    participants: [{ id: 'local', name: '', number: '' }],
    pending,
  };
  const entries = distribution(pool, [], game);
  function draw() {
    if (pending || !entries.length) return;
    let value = Math.random();
    const { id: option, name, tier, kind } = entries.find((p) => (value -= p.probability) < 0) ?? entries.at(-1)!;
    setPending({
      id: crypto.randomUUID(),
      sequence: rounds.length + 1,
      studentId: 'local',
      prize: { id: option, name, tier, kind },
      drawnAt: new Date().toISOString(),
      slotSymbol: game === 'slot' ? symbols[Number(option)] : undefined,
    });
  }
  return (
    <RewardStage
      activity={activity}
      pool={pool}
      rounds={[]}
      pending={pending}
      busy={false}
      onDraw={draw}
      onFinish={(cancel) => {
        if (pending && !cancel) setRounds([...rounds, settleRound(pending, false, new Date().toISOString())]);
        setPending(null);
      }}
      publicOptions={
        <>
          <section className="qr-stage-panel">
            <strong>选项与权重</strong>
            {rows.map((row, i) => (
              <label key={i} className="pt-entry">
                <span>
                  {game === 'wheel'
                    ? entries.findIndex((p) => p.id === String(i)) >= 0
                      ? entries.findIndex((p) => p.id === String(i)) + 1 + '号 '
                      : ''
                    : game === 'slot'
                      ? slotSymbols[symbols[i]] + ' / '
                      : ''}
                  {row}
                </span>
                {!pool.prizes[i].quantity ? (
                  <small>已抽中</small>
                ) : (
                  <input
                    aria-label={row + '权重'}
                    type="number"
                    min={1}
                    max={100}
                    disabled={!!pending}
                    value={weights[i]}
                    onChange={(e) => {
                      const n = Math.min(100, Math.max(1, Math.trunc(+e.target.value)));
                      setWeights(weights.map((w, j) => (i === j ? n : w)));
                    }}
                  />
                )}
              </label>
            ))}
          </section>
          <section className="qr-stage-panel">
            <strong>抽取记录　{rounds.length}</strong>
            <p>{rounds.map((r) => r.prize.name).join('、')}</p>
            <button disabled={!!pending || !rounds.length} onClick={() => setRounds([])}>
              重开一轮
            </button>
            {document.fullscreenEnabled && (
              <button
                aria-label="全屏"
                onClick={() =>
                  void (document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen())
                }
              >
                <Maximize size={16} />
              </button>
            )}
          </section>
        </>
      }
    />
  );
}
