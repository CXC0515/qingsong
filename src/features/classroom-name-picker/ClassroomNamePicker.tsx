import { useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { GlassButton } from '../../components/glass/Glass';
import type { RosterStudent, SchoolClass } from '../../domain/types';
import { apiFetch } from '../../services/apiClient';
import { downloadFile } from '../classroom-rewards/download';
import { initialPickerState, type PickerState } from './model';
import { Picker } from './Picker';

export default function ClassroomNamePicker({ classes, students, initialClassId, identityKey, onBack }: {
  classes: SchoolClass[]; students: RosterStudent[]; initialClassId: string; identityKey: string; onBack: () => void;
}) {
  const [classId, setClassId] = useState(initialClassId);
  const activeClasses = classes.filter(item => item.status === 'active');
  const selected = activeClasses.find(item => item.id === classId) ?? activeClasses[0];
  const roster = useMemo(() => students.filter(student => student.classId === selected?.id && student.enrollmentStatus === 'active')
    .sort((first, second) => first.studentNo.localeCompare(second.studentNo, 'zh-CN', { numeric: true }))
    .map(({ id, studentNo, name }) => ({ id, studentNo, name })), [students, selected?.id]);

  async function download(state: PickerState) {
    if (!selected) return;
    const { batches: _batches, ...configuration } = state;
    const response = await apiFetch('/api/classroom-name-picker/html', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classId: selected.id, state: { ...configuration, batches: [] } }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error('Download failed');
    downloadFile(selected.name + '-随机点名.html', await response.blob());
  }

  return <section className="cnp cnp-workspace">
    <div className="cnp-header">
      <div className="cnp-actions">
        <GlassButton aria-label="返回课堂工具箱" onClick={onBack}><ArrowLeft size={18} aria-hidden /></GlassButton>
        <h1>随机点名</h1>
      </div>
      <select aria-label="班级" value={selected?.id ?? ''} onChange={event => setClassId(event.target.value)} disabled={!activeClasses.length}>
        {!activeClasses.length && <option value="">暂无可选班级</option>}
        {activeClasses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </div>
    {selected && roster.length > 0
      ? <Picker key={JSON.stringify([identityKey, selected.id])} students={roster} className={selected.name}
          initial={initialPickerState()} storageKey={'qingsong:name-picker:' + JSON.stringify([identityKey, selected.id])} onDownload={download} />
      : <p>{selected ? '这个班级暂无在籍学生。' : '请先在班级管理中创建班级。'}</p>}
  </section>;
}
