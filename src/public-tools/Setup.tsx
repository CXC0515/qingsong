import { useState } from 'react';
import { Trash2, FileUp, Download } from 'lucide-react';
import { item, limit, parseRoster, validateItems, type Item, type Mode } from './draw';
import { download, readFile, type Preview } from './workbook';
import { parseList, type Tool } from './registry';
const modes = { prizes: '只抽奖品', people: '只抽人', both: '人和奖品一起抽' };
export type Settings = { mode: Mode; text: string; items: Item[]; repeat: boolean; repeatPrize: boolean };
export function Setup({
  tool,
  value,
  set,
  start,
}: {
  tool: Tool;
  value: Settings;
  set: (s: Settings) => void;
  start: () => void;
}) {
  const picker = tool === 'picker';
  const { mode, text, items, repeat, repeatPrize } = value;
  const people = parseRoster(text);
  const [error, warn] = useState('');
  const [busy, wait] = useState(false);
  const [preview, show] = useState<Preview>();
  const max = limit(tool);
  const roster = mode !== 'prizes';
  const prizes = mode !== 'people';
  const filled = items.filter((p) => p.name.trim() || p.stock || p.weight);
  const sum = filled.reduce((s, p) => s + Number(p.weight || 1), 0);
  const invalid =
    (roster &&
    (people.length > 2000 || people.some((p) => !p.name || p.name.length > 200 || p.studentNo.length > 160))
      ? '请核对名单，最多 2000 人，姓名 1 至 200 字，学号最多 160 字'
      : '') || (prizes ? validateItems(filled, max) : '');
  function edit(patch: Partial<Settings>) {
    warn('');
    set({ ...value, ...patch });
  }
  function change(i: number, patch: Partial<Item>) {
    edit({ items: items.map((row, j) => (i === j ? { ...row, ...patch } : row)) });
  }
  async function load(file?: File) {
    wait(true);
    warn('');
    try {
      if (!file) {
        await download();
        return;
      }
      const next = await readFile(file, mode, picker);
      if (next.items && next.items.length > max) throw Error('这个工具最多支持 ' + max + ' 种奖品');
      show(next);
    } catch (e) {
      warn(e instanceof Error ? e.message : '操作失败，请重试');
    } finally {
      wait(false);
    }
  }
  function apply(data: Preview) {
    const nextMode =
      data.roster && data.items
        ? 'both'
        : data.roster
          ? filled.length
            ? 'both'
            : 'people'
          : people.length
            ? 'both'
            : 'prizes';
    edit({
      text: data.roster ?? text,
      items: data.items ?? items,
      mode: nextMode,
      repeatPrize: data.items ? true : repeatPrize,
    });
    show(undefined);
  }
  return (
    <section className="pt-form pt-setup">
      {preview ? (
        <article>
          <h2>导入预览</h2>
          {preview.roster && (
            <>
              <h3>参与名单（{parseRoster(preview.roster).length} 人）</h3>
              <pre>{preview.roster}</pre>
            </>
          )}
          {preview.items && (
            <>
              <h3>奖品设置（{preview.items.length} 种）</h3>
              <pre>
                {[
                  '奖品名称\t数量\t权重',
                  ...preview.items.map((p) => [p.name, p.stock || '不限', p.weight || 1].join('\t')),
                ].join('\n')}
              </pre>
            </>
          )}
          <p>仅替换上面列出的内容，导入后可继续编辑。</p>
          <footer>
            <button onClick={() => show(undefined)}>取消</button>
            <button className="pt-primary" onClick={() => apply(preview)}>
              确认导入
            </button>
          </footer>
        </article>
      ) : (
        <>
          {!picker && (
            <nav aria-label="抽取方式">
              {(Object.keys(modes) as Mode[]).map((k) => (
                <button key={k} aria-pressed={mode === k} onClick={() => edit({ mode: k })}>
                  {modes[k]}
                </button>
              ))}
            </nav>
          )}
          <div className="pt-actions">
            <label className="pt-upload">
              <FileUp size={18} />
              {busy ? '处理中…' : '导入 Excel'}
              <input
                type="file"
                disabled={busy}
                accept=".xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void load(f);
                }}
              />
            </label>
            <button disabled={busy} onClick={() => void load()}>
              <Download size={16} />
              下载模板
            </button>
          </div>
          <small>.xlsx 不超过 2 MB，仅本机处理，刷新清空。</small>
          <div className={mode === 'both' ? 'pt-columns' : 'pt-columns pt-single'}>
            {roster && (
              <article>
                <div className="pt-line">
                  <label htmlFor="items">参与名单　{people.length} 人</label>
                  <button onClick={() => edit({ text: text ? '' : '小宇\n小雨\n安安\n乐乐\n晨晨\n宁宁' })}>
                    {text ? '清空名单' : '填入示例'}
                  </button>
                </div>
                <textarea
                  id="items"
                  autoComplete="off"
                  value={text}
                  onChange={(e) => edit({ text: e.target.value })}
                  placeholder="每行一个姓名，也可粘贴含学号和姓名表头的两列数据"
                />
                <label className="pt-check">
                  <input type="checkbox" checked={repeat} onChange={(e) => edit({ repeat: e.target.checked })} />
                  允许重复抽人
                </label>
              </article>
            )}
            {prizes && (
              <article>
                <div className="pt-line">
                  <strong>奖品设置　{filled.length} 种</strong>
                  <button
                    onClick={() =>
                      edit({
                        items: filled.length
                          ? [item()]
                          : [item('文具套装', '1', '10'), item('星星贴纸', '5', '30'), item('再接再厉', '', '60')],
                      })
                    }
                  >
                    {filled.length ? '清空奖品' : '填入示例'}
                  </button>
                </div>
                <div className="pt-prize">
                  <span>奖品名称</span>
                  <span>数量</span>
                  <span>权重</span>
                  <span>概率</span>
                </div>
                {items.map((row, i) => (
                  <div key={i} className="pt-prize">
                    <input
                      aria-label={'奖品名称 ' + (i + 1)}
                      placeholder="输入或粘贴"
                      value={row.name}
                      onChange={(e) => change(i, { name: e.target.value })}
                      onPaste={(e) => {
                        const raw = e.clipboardData.getData('text/plain').trim();
                        if (!/[\n\t,，、;；]/.test(raw)) return;
                        e.preventDefault();
                        const pasted = raw.includes('\t')
                          ? raw
                              .split(/\r?\n/)
                              .map((s) => s.split('\t').map((c) => c.trim()))
                              .filter((r, j) => j || !['奖品名称', '奖品'].includes(r[0]))
                              .map(([n, q, w]) => item(n, q, w))
                          : parseList(raw).map((n) => item(n));
                        if (!pasted.length) return;
                        const next = [...items];
                        next.splice(i, 1, ...pasted);
                        if (next.length > max) warn('最多支持 ' + max + ' 种奖品');
                        else edit({ items: next });
                      }}
                    />
                    <input
                      aria-label={'数量 ' + (i + 1)}
                      inputMode="numeric"
                      placeholder="不限"
                      disabled={!repeatPrize}
                      value={repeatPrize ? row.stock : '1'}
                      onChange={(e) => change(i, { stock: e.target.value })}
                    />
                    <input
                      aria-label={'权重 ' + (i + 1)}
                      inputMode="numeric"
                      placeholder="1"
                      value={row.weight}
                      onChange={(e) => change(i, { weight: e.target.value })}
                    />
                    <span>
                      {row.name && sum > 0 && Number(row.weight || 1) > 0
                        ? percent(Number(row.weight || 1) / sum)
                        : '—'}
                    </span>
                    <button
                      aria-label={'删除奖品 ' + (i + 1)}
                      onClick={() =>
                        edit({ items: items.length === 1 ? [item()] : items.filter((_, j) => j !== i) })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                <div className="pt-line">
                  <button disabled={items.length >= max} onClick={() => edit({ items: [...items, item()] })}>
                    ＋ 添加奖品
                  </button>
                  <small>最多 {max} 种</small>
                </div>
                <label className="pt-check">
                  <input
                    type="checkbox"
                    checked={!repeatPrize}
                    onChange={(e) => edit({ repeatPrize: !e.target.checked })}
                  />
                  每种奖品只抽一次
                </label>
              </article>
            )}
          </div>
          {(error || invalid) && <p role="alert">{error || invalid}</p>}
          <footer>
            <button
              disabled={busy || !!invalid || (roster && !people.length) || (prizes && !filled.length)}
              className="pt-primary"
              onClick={start}
            >
              {picker ? '进入点名' : '开始抽取'}
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
export function percent(value: number) {
  return value > 0 && value < 0.001 ? '<0.1%' : Number((value * 100).toFixed(1)) + '%';
}
