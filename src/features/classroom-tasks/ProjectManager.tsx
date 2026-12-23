import { useState } from 'react';
import { taskApi } from '../../services/classroomTaskApi';
import type { RecordProject } from '../../domain/classroomTasks';
import ResponsiveDialog from '../../components/ResponsiveDialog';
import { GlassButton } from '../../components/glass/Glass';
export function ProjectManager({
  projects,
  change,
}: {
  projects: RecordProject[];
  change: (p: RecordProject[]) => void;
}) {
  const [open, show] = useState(false),
    [busy, set] = useState(false),
    [error, fail] = useState('');
  async function toggle(p: RecordProject) {
    set(true);
    fail('');
    try {
      change(await taskApi.visibility(p.key, !p.hidden));
    } catch {
      fail('项目状态未确认，请刷新核对后重试。');
    } finally {
      set(false);
    }
  }
  return (
    <>
      <GlassButton
        onClick={() => {
          if (window.dispatchEvent(new Event('classroom-task-before-leave', { cancelable: true }))) show(true);
        }}
      >
        管理项目
      </GlassButton>
      {open && (
        <ResponsiveDialog title="管理课堂项目" busy={busy} onClose={() => show(false)}>
          {error && <p role="alert">{error}</p>}
          {[false, true].map((custom) => (
            <section key={String(custom)}>
              <h4 className="font-semibold">{custom ? '自定义项目' : '固定项目'}</h4>
              {projects
                .filter((p) => p.key.startsWith('project-') === custom)
                .map((p) => (
                  <div className="flex items-center justify-between gap-2 py-1 text-sm" key={p.key}>
                    <span>{p.label}</span>
                    <GlassButton disabled={busy} onClick={() => toggle(p)}>
                      {p.hidden ? (custom ? '恢复' : '显示') : custom ? '归档' : '隐藏'}
                    </GlassButton>
                  </div>
                ))}
            </section>
          ))}
        </ResponsiveDialog>
      )}
    </>
  );
}
