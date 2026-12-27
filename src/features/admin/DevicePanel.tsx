import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/apiClient';
import { GlassButton, GlassSurface } from '../../components/glass/Glass';
import ResponsiveDialog from '../../components/ResponsiveDialog';
type Devices = {
  list: {
    id: string;
    name: string;
    idle: number;
    created: number;
    expires: number;
    last: number | null;
    revoked: number | null;
  }[];
  requests: { id: string; expires: number }[];
  accounts: { id: string; name: string; email: string; restricted: number }[];
};
const date = (time: number) => new Date(time).toLocaleString('zh-CN', { hour12: false });
export default function DevicePanel() {
  const [data, set] = useState<Devices>();
  const [code, changeCode] = useState(''),
    [name, changeName] = useState(''),
    [idle, changeIdle] = useState(15);
  const [message, notify] = useState(''),
    [busy, wait] = useState(false);
  const [action, ask] = useState<{ title: string; path: string; body: object }>();
  async function refresh() {
    const r = await apiFetch('/api/admin/devices');
    if (!r.ok) throw Error();
    set(await r.json());
  }
  useEffect(() => {
    void refresh().catch(() => notify('未能读取设备，请刷新重试'));
  }, []);
  async function update(path: string, body: object) {
    if (busy) return;
    wait(true);
    notify('');
    try {
      const r = await apiFetch('/api/admin/devices/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        notify(path === 'approve' ? '请核对配对码是否正确且未过期' : '操作未完成，请刷新后重试');
        return;
      }
      if (path === 'approve') {
        changeCode('');
        changeName('');
      }
      notify(path === 'approve' ? '已批准，请保持申请页面打开，配对后刷新查看' : '已更新');
      await refresh();
    } catch {
      notify('连接中断，请刷新核对结果');
    } finally {
      wait(false);
      ask(undefined);
    }
  }
  return (
    <GlassSurface className="p-5">
      <div className="grid gap-5 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">设备管理</h2>
          <GlassButton
            onClick={() =>
              void refresh()
                .then(() => notify(''))
                .catch(() => notify('刷新失败'))
            }
          >
            刷新
          </GlassButton>
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void update('approve', { code, name, idle });
          }}
        >
          <input
            required
            pattern="[0-9]{8}"
            inputMode="numeric"
            aria-label="配对码"
            placeholder="8 位配对码"
            value={code}
            onChange={(e) => changeCode(e.target.value.trim())}
            className="min-h-11 w-36 max-w-full rounded-xl bg-black/5 px-3 text-base"
          />
          <input
            required
            maxLength={60}
            aria-label="设备名称"
            placeholder="设备名称"
            className="min-h-11 w-48 max-w-full rounded-xl bg-black/5 px-3 text-base"
            value={name}
            onChange={(e) => changeName(e.target.value)}
          />
          <select
            className="min-h-11 max-w-full rounded-xl px-2 text-base"
            aria-label="闲置锁定"
            value={idle}
            onChange={(e) => changeIdle(+e.target.value)}
          >
            <option value={15}>教室，闲置 15 分钟锁定</option>
            <option value={60}>办公室，闲置 60 分钟锁定</option>
          </select>
          <GlassButton type="submit" disabled={busy} variant="primary">
            批准设备
          </GlassButton>
        </form>
        {message && <p role="status">{message}</p>}
        {data && (
          <>
            <h3>待审批（{data.requests.length}）</h3>
            {data.requests.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{date(r.expires)} 过期</span>
                <GlassButton onClick={() => ask({ title: '拒绝此申请？', path: 'reject', body: { id: r.id } })}>
                  拒绝
                </GlassButton>
              </div>
            ))}
            <h3>设备记录（{data.list.length}）</h3>
            {data.list.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 break-all">
                  <strong>{d.name}</strong>
                  <p>
                    授权于 {date(d.created)}，{d.revoked ? '已撤销' : date(d.expires) + ' 到期'}
                  </p>
                  {d.last && <p>最近使用 {date(d.last)}</p>}
                </div>
                {!d.revoked && d.expires > Date.now() && (
                  <GlassButton
                    onClick={() =>
                      ask({ title: '撤销「' + d.name + '」并结束登录？', path: 'revoke', body: { id: d.id } })
                    }
                  >
                    撤销
                  </GlassButton>
                )}
              </div>
            ))}
            <h3>教师访问范围</h3>
            {data.accounts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="break-all">
                  {a.name}（{a.email}）
                </span>
                <GlassButton
                  onClick={() =>
                    ask({
                      title:
                        '将「' + a.name + '」改为' + (a.restricted ? '双站可用？' : '仅工具站可用并退出原站？'),
                      path: 'access',
                      body: { id: a.id, restricted: !a.restricted },
                    })
                  }
                >
                  {a.restricted ? '仅工具站' : '双站可用'}
                </GlassButton>
              </div>
            ))}
          </>
        )}
        {action && (
          <ResponsiveDialog title={action.title} onClose={() => ask(undefined)}>
            <div className="flex justify-end gap-2">
              <GlassButton onClick={() => ask(undefined)}>取消</GlassButton>
              <GlassButton disabled={busy} onClick={() => void update(action.path, action.body)}>
                确认
              </GlassButton>
            </div>
          </ResponsiveDialog>
        )}
      </div>
    </GlassSurface>
  );
}
