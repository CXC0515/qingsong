import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { Router } from 'express';
import { z } from 'zod';
import { pickerKitSchema, pickerStateSchema } from '../../src/features/classroom-name-picker/model';
import { listClasses, listStudents } from '../repositories/rosterRepository';

const router = Router();
const requestSchema = z.object({ classId: z.string().min(1).max(160), state: pickerStateSchema });
let assets: { script: string; style: string } | undefined;

router.post('/classroom-name-picker/html', (req, res) => {
  const input = requestSchema.safeParse(req.body);
  if (!input.success) {
    res.status(422).json({ message: '点名设置有误，请检查权重后重新下载。' });
    return;
  }
  const { classId, state } = input.data;
  const classroom = listClasses().find(item => item.id === classId && item.status === 'active');
  if (!classroom) {
    res.status(404).json({ message: '当前工作区找不到这个班级，请重新选班。' });
    return;
  }
  const students = listStudents(classId).filter(student => student.enrollmentStatus === 'active')
    .sort((first, second) => first.studentNo.localeCompare(second.studentNo, 'zh-CN', { numeric: true }))
    .map(({ id, name, studentNo }) => ({ id, name, studentNo }));
  const studentIds = new Set(students.map(student => student.id));
  const kit = pickerKitSchema.safeParse({
    id: randomUUID(), className: classroom.name, students,
    state: {
      ...state, batches: [], excluded: state.excluded.filter(id => studentIds.has(id)),
      overrides: Object.fromEntries(Object.entries(state.overrides).filter(([id]) => studentIds.has(id))),
    },
  });
  if (!kit.success) {
    res.status(422).json({ message: '当前班级名单无法生成点名文件，请核对在籍学生后重试。' });
    return;
  }
  if (!assets) {
    const entry = fileURLToPath(new URL('../../src/features/classroom-name-picker/offline.tsx', import.meta.url));
    const { outputFiles } = buildSync({
      entryPoints: [entry], bundle: true, write: false, outfile: 'offline.js',
      minify: true, jsx: 'automatic', target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' },
    });
    assets = {
      script: outputFiles.find(file => file.path.endsWith('.js'))!.text.replace(/<\/script/gi, '<\\/script'),
      style: outputFiles.find(file => file.path.endsWith('.css'))!.text,
    };
  }
  const config = JSON.stringify(kit.data).replace(/</g, '\\u003c');
  const html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>随机点名</title>'
    + '<style>' + assets.style + '</style></head><body class="cnp-offline"><main id="cnp-root"></main>'
    + '<script type="application/json" id="cnp-kit">' + config + '</script><script>' + assets.script + '</script></body></html>';
  res.set('Cache-Control', 'no-store').attachment('classroom-name-picker.html').type('html').send(html);
});

export default router;
