import type { Student } from '../../domain/types';

type Person = Pick<Student, 'id' | 'studentNo' | 'name'>;
export function matchRoster(rows: string[][], students: Person[]) {
  const ids = new Set<string>();
  const normalize = (v: string) => v.trim().replace(/^0+(?=\d)/, '');
  for (const [i, row] of rows.entries()) {
    const cells = row.map((value) => value.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);
    if (!cells.length || (!i && cells.every((v) => ['学号', '姓名'].includes(v)))) continue;
    const [first, second] = cells;
    const matches = students.filter((s) => {
      const number = normalize(s.studentNo) === normalize(first);
      return second ? number && s.name === second : number || s.name === first;
    });
    if (matches.length !== 1 || cells.length > 2)
      throw Error('第 ' + (i + 1) + ' 行无法唯一匹配本班学生，名单未修改。请核对学号和姓名。');
    ids.add(matches[0].id);
  }
  if (!ids.size) throw Error('文件中没有学生，名单未修改。请选择含学号或姓名的文件。');
  return [...ids];
}
export async function importRoster(file: File, students: Person[]) {
  if (file.size > 2 * 1024 * 1024) throw Error('文件超过 2 MB，名单未修改。请仅保留本班名单。');
  const rows: string[][] = [];
  try {
    if (/\.xlsx$/i.test(file.name)) {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      workbook.worksheets[0]?.eachRow((row) => {
        rows.push([row.getCell(1).text, row.getCell(2).text, row.getCell(3).text]);
      });
    } else {
      for (const line of (await file.text()).split(/\r?\n/)) rows.push(line.trim().split(/[,，\t]|\s+/));
    }
  } catch {
    throw Error('无法读取文件，名单未修改。请使用 XLSX、CSV 或 TXT。');
  }
  return matchRoster(rows, students);
}
