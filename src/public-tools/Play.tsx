import { useState } from 'react';
import { ArrowLeft, Maximize } from 'lucide-react';
import { Picker } from '../features/classroom-name-picker/Picker';
import { initialPickerState } from '../features/classroom-name-picker/model';
import { names, type Tool } from './registry';
import { RewardStage } from '../features/classroom-rewards/RewardStage';
import {
  distribution,
  settleRound,
  slotSymbols,
  type Activity,
  type Pending,
  type Round,
} from '../domain/classroomRewards';
import { available, item, parseRoster, resultRows, stagePool, stockLeft, symbols } from './draw';
import { download } from './workbook';
import { Setup, percent, type Settings } from './Setup';
import '../components/glass/runtime/liquid-glass.css';

export default function Play({ tool }: { tool: Tool }) {
  const picker = tool === 'picker';
  const [settings, set] = useState<Settings>({
    mode: picker ? 'people' : 'prizes',
    items: [item()],
    text: '',
    repeat: picker,
    repeatPrize: true,
  });
  const [playing, play] = useState(false);
  return (
    <main className="pt-page">
      <header>
        <a href="/">
          <ArrowLeft size={18} />
          工具箱
        </a>
        <h1>{names[tool]}</h1>
        {playing ? (
          <button
            onClick={() => {
              if (window.confirm('返回设置将清空本轮记录，继续吗？')) play(false);
            }}
          >
            重新设置
          </button>
        ) : (
          <span />
        )}
      </header>
      {!playing ? (
        <Setup
          tool={tool}
          value={settings}
          set={set}
          start={() => {
            play(true);
            window.scrollTo(0, 0);
          }}
        />
      ) : picker ? (
        <Picker
          students={parseRoster(settings.text)}
          className="随机点名"
          initial={{ ...initialPickerState(), repeat: settings.repeat }}
        />
      ) : (
        <Draw tool={tool} value={settings} />
      )}
    </main>
  );
}
function Draw({ tool, value }: { tool: Tool; value: Settings }) {
  const [id] = useState(() => crypto.randomUUID());
  const [rounds, setRounds] = useState<Round[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, notify] = useState('');
  const game = tool === 'lucky' ? 'slot' : tool === 'gacha' ? 'gashapon' : 'wheel';
  const only = value.mode === 'people';
  const people = value.mode === 'prizes' ? [] : parseRoster(value.text);
  const eligible = available(people, value.repeat, rounds);
  const items = only ? [] : value.items.filter((p) => p.name.trim()).map((p) => ({ ...p, name: p.name.trim() }));
  const left = stockLeft(items, rounds, value.repeatPrize);
  const pool = stagePool(items, left, people.length ? eligible.length : 1, only);
  const entries = distribution(pool, [], game);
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
  const records = resultRows(rounds, people, items);
  function draw() {
    if (pending || !entries.length) return;
    const index = Math.floor(Math.random() * eligible.length);
    const person = eligible[index];
    let ticket = Math.random();
    // Numbered sectors group large rosters. The selected person is uniform across all eligible rows.
    const prize = only
      ? entries[index % entries.length]
      : (entries.find((p) => (ticket -= p.probability) < 0) ?? entries.at(-1)!);
    const label =
      person && people.some((p) => p.id !== person.id && p.name === person.name)
        ? person.name + '（' + (person.studentNo || person.id) + '）'
        : person?.name;
    const name = [label, only ? '' : prize.name].filter(Boolean).join('　');
    setPending({
      id: crypto.randomUUID(),
      sequence: rounds.length + 1,
      studentId: person?.id ?? 'local',
      prize: { id: prize.id, name, tier: prize.tier, kind: prize.kind },
      drawnAt: new Date().toISOString(),
      slotSymbol: game === 'slot' ? symbols[Number(prize.id)] : undefined,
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
        notify('');
      }}
      publicOptions={
        <>
          <section className="qr-stage-panel">
            <strong>抽取记录　{records.length}</strong>
            {people.length > 0 && (
              <p>
                可参与 {eligible.length} / {people.length} 人
              </p>
            )}
            <ol>
              {records
                .slice()
                .reverse()
                .map(([n, no, name, prize]) => (
                  <li key={n}>
                    {n}. {[no, name, prize].filter(Boolean).join('　')}
                  </li>
                ))}
            </ol>
            <button
              disabled={!!pending || !records.length}
              onClick={() => void download(records).catch(() => notify('导出失败，请重试'))}
            >
              导出 Excel
            </button>
            <button
              disabled={!!pending || !records.length}
              onClick={() => {
                if (window.confirm('清空本轮记录并恢复全部名额和库存？')) {
                  setRounds([]);
                  notify('');
                }
              }}
            >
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
            {notice && <p role="alert">{notice}</p>}
          </section>
          <section className="qr-stage-panel">
            {only ? (
              <details>
                <summary>参与名单（{eligible.length} 人）</summary>
                <ol>
                  {eligible.map((p, i) => (
                    <li key={p.id}>
                      {game === 'slot'
                        ? slotSymbols[symbols[i % entries.length]]
                        : game === 'wheel'
                          ? (i % entries.length) + 1 + '号'
                          : ''}
                      　{p.studentNo} {p.name}
                    </li>
                  ))}
                </ol>
              </details>
            ) : (
              <>
                <strong>奖品与剩余数量</strong>
                {items.map((row, i) => {
                  const j = entries.findIndex((p) => p.id === String(i));
                  return (
                    <div className="pt-entry" key={i}>
                      <span>
                        {game === 'wheel' && j >= 0
                          ? j + 1 + '号 '
                          : game === 'slot'
                            ? slotSymbols[symbols[i]] + ' / '
                            : ''}
                        {row.name}
                      </span>
                      <span>
                        {!left[i]
                          ? '已抽完'
                          : (isFinite(left[i]) ? left[i] + ' 份' : '不限') +
                            '　' +
                            percent(entries[j]?.probability ?? 0)}
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </section>
        </>
      }
    />
  );
}
