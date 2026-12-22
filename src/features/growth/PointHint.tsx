import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/apiClient';
import type { RecordProject } from '../../domain/classroomTasks';

export function PointHint({ classId, project, date }: { classId: string; project: RecordProject; date: string }) {
  const [rate, set] = useState(0);
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const r = await apiFetch('/api/growth/rules?classId=' + encodeURIComponent(classId));
        if (!r.ok) return;
        const info = await r.json();
        if (live) set(date >= info.start ? info.scores[project.key] || 0 : 0);
      } catch {
        if (live) set(0);
      }
    };
    void load();
    window.addEventListener('focus', load);
    return () => {
      live = false;
      window.removeEventListener('focus', load);
    };
  }, [classId, project.key, date]);
  return rate > 0 ? (
    <p className="mb-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
      {project.category === 'study' ? '首次达标' : '每次记录'} +{rate} 分
      {project.category === 'study' ? '，补测不加分' : ''}
    </p>
  ) : null;
}
