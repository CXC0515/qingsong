import { lazy, Suspense, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Search, ArrowUpRight, ArrowRight, UsersRound, FerrisWheel, Candy, Cherry, SunMedium } from 'lucide-react';
import { keys, names, matchTools } from './registry';
import './tools.css';

const Play = lazy(() => import('./Play'));
const Teacher = lazy(() => import('./Teacher'));
const Projection = lazy(() =>
  import('../features/classroom-rewards/RewardStage').then((m) => ({ default: m.Projection })),
);
const icons = { picker: UsersRound, wheel: FerrisWheel, gacha: Candy, lucky: Cherry };
const path = location.pathname;
const tool = keys.find((k) => path === '/' + k);
const params = new URLSearchParams(location.search);
const projection = params.get('rewardProjection');
const activation = ['/register', '/reset-password'].includes(path) && !!params.get('token');
async function access(action: string, body: object = {}) {
  const response = await fetch('/api/devices/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-demo-csrf': '1' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (response.status === 404) return { error: '未找到匹配工具' };
  if (response.status === 429) return { error: '请求过于频繁，请稍后再试' };
  if (!response.ok) throw Error();
  return response.json() as Promise<{ code?: string; ready?: boolean; error?: string }>;
}

function Home() {
  const [q, query] = useState('');
  const [code, pair] = useState('');
  const [notice, notify] = useState('');
  const [busy, wait] = useState(false);
  const [teacher, enter] = useState(activation);
  const matches = matchTools(q);
  useEffect(() => {
    if (path === '/') {
      const message = sessionStorage.getItem('tools-notice');
      if (message) {
        notify(message);
        sessionStorage.removeItem('tools-notice');
      }
    }
    if (path !== '/' || activation || params.has('demo') || !sessionStorage.getItem('workspace')) return;
    const abort = new AbortController();
    fetch('/api/devices/status', { cache: 'no-store', signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((state) => {
        if (state?.signedIn) enter(true);
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!code) return;
    let stopped = false;
    let timer: number;
    const poll = async () => {
      try {
        const result = await access('claim');
        if (stopped) return;
        if (result.ready) {
          pair('');
          enter(true);
          return;
        }
        if (result.error) {
          pair('');
          notify('配对已结束，请重新申请');
          return;
        }
        notify('');
      } catch {
        if (!stopped) notify('连接暂时中断，正在重试');
      }
      if (!stopped) timer = window.setTimeout(poll, 3500);
    };
    timer = window.setTimeout(poll, 2500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [code]);
  async function submit() {
    if (busy) return;
    if (!q.trim().startsWith('/')) {
      if (matches.length === 1) location.assign('/' + matches[0]);
      return;
    }
    wait(true);
    try {
      const result = await access('enter', { command: q.trim() });
      query('');
      if (result.ready) enter(true);
      else if (result.code) pair(result.code);
      else notify(result.error || '请稍后再试');
    } catch {
      notify('暂时无法连接，请稍后重试');
    } finally {
      wait(false);
    }
  }
  if (teacher) return <Teacher activation={activation} />;
  return (
    <div className="pt-home">
      <main>
        <h1>
          <SunMedium size={36} strokeWidth={2.15} />
          拾光工具箱
        </h1>
        {code ? (
          <section className="pt-form">
            <h2>验证当前浏览器</h2>
            <strong className="pt-code">{code}</strong>
            <p>请让管理员在原站的「设备管理」输入配对码。10 分钟内有效，批准后自动继续。</p>
            <button onClick={() => location.replace('/')}>取消</button>
          </section>
        ) : (
          <>
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <Search size={21} />
              <input
                type="search"
                placeholder="搜索工具"
                aria-label="搜索工具"
                value={q}
                maxLength={80}
                spellCheck={false}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
                }}
                onChange={(e) => {
                  query(e.target.value);
                  notify('');
                }}
              />
              <button aria-label="搜索" disabled={busy}>
                <ArrowRight size={20} />
              </button>
            </form>
            <nav>
              {matches.map((k) => {
                const Icon = icons[k];
                return (
                  <a key={k} className={'pt-' + k} href={'/' + k}>
                    <i>
                      <Icon size={32} strokeWidth={1.75} />
                    </i>
                    {names[k]}
                    <ArrowUpRight size={18} />
                  </a>
                );
              })}
            </nav>
          </>
        )}
        <p role="status">{notice || (!matches.length && !code && !busy ? '未找到匹配工具' : '')}</p>
      </main>
      <footer>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">
          苏ICP备2026068672号-1
        </a>
      </footer>
    </div>
  );
}
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});
createRoot(document.getElementById('root')!).render(
  <Suspense
    fallback={
      <p role="status" className="pt-loading">
        加载中…
      </p>
    }
  >
    {projection && /^[a-z0-9-]{1,80}$/i.test(projection) ? (
      <Projection id={projection} />
    ) : tool ? (
      <Play tool={tool} />
    ) : (
      <Home />
    )}
  </Suspense>,
);
