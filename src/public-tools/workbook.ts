import type { Workbook } from 'exceljs';
import { item, type Item, type Mode } from './draw';

export type Preview = { roster?: string; items?: Item[] };
const find = (cells: string[], names: string[]) => cells.findIndex((c) => names.includes(c));
export function readSheets(book: Workbook, target: Mode, picker: boolean): Preview {
  const result: Preview = {};
  for (const sheet of book.worksheets) {
    if (sheet.state === 'hidden' || sheet.state === 'veryHidden' || !sheet.actualRowCount) continue;
    const header: string[] = [];
    sheet.getRow(1).eachCell((cell, col) => {
      header[col - 1] = cell.text.trim();
    });
    const person = find(header, ['姓名', '学生姓名', '名字', '参与人', '参与名单']);
    const prize = find(header, ['奖品', '奖品名', '奖品名称', '奖项', '选项']);
    const no = find(header, ['学号', '编号']);
    const stock = find(header, ['数量', '库存', '份数']);
    const weight = find(header, ['权重']);
    const kind: Mode =
      person >= 0
        ? 'people'
        : prize >= 0
          ? 'prizes'
          : sheet.name === '参与名单'
            ? 'people'
            : sheet.name === '奖品设置'
              ? 'prizes'
              : target;
    if (person >= 0 && prize >= 0) throw Error('请将名单和奖品分在两个工作表中');
    if (picker && kind === 'prizes') continue;
    const hasHeader = person >= 0 || prize >= 0;
    if (!hasHeader && book.worksheets.length > 1 && !['参与名单', '奖品设置'].includes(sheet.name)) continue;
    if (kind === 'both') throw Error('请在首行标明「姓名」或「奖品名称」');
    if (!hasHeader && sheet.actualColumnCount > 1) throw Error('多列表格请在首行标明「姓名」或「奖品名称」');
    const lines: string[] = [];
    const items: Item[] = [];
    sheet.eachRow((row, i) => {
      if (hasHeader && i === 1) return;
      const get = (col: number) =>
        col < 0
          ? ''
          : row
              .getCell(col + 1)
              .text.trim()
              .replace(/[\r\n\t]+/g, ' ');
      const name = get(Math.max(0, person, prize));
      if (!name) {
        if ([get(no), get(stock), get(weight)].some(Boolean)) throw Error(sheet.name + ' 第 ' + i + ' 行缺少名称');
        return;
      }
      if (kind === 'people') {
        if (lines.length >= 2000 || name.length > 200 || get(no).length > 160)
          throw Error('名单最多 2000 人，姓名最多 200 字，学号最多 160 字');
        const numberCell = no >= 0 ? row.getCell(no + 1) : undefined;
        const format = numberCell?.numFmt ?? '';
        const number =
          typeof numberCell?.value === 'number' && /^0{1,160}$/.test(format)
            ? get(no).padStart(format.length, '0')
            : get(no);
        lines.push(number + '\t' + name);
      } else {
        if (items.length >= 40) throw Error('奖品最多 40 种');
        items.push(item(name, get(stock), get(weight)));
      }
    });
    if (lines.length) {
      if (result.roster) throw Error('检测到多份名单，请只保留一份');
      result.roster = ['学号\t姓名', ...lines].join('\n');
    }
    if (items.length) {
      if (result.items) throw Error('检测到多份奖品，请只保留一份');
      result.items = items;
    }
  }
  if (!result.items && !result.roster) throw Error(picker ? '未找到姓名，请检查姓名列' : '没有可导入的名单或奖品');
  return result;
}
async function createBook() {
  const { default: ExcelJS } = await import('exceljs');
  return new ExcelJS.Workbook();
}
export async function readFile(file: File, target: Mode, picker: boolean) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 2 * 1024 * 1024) throw Error('请选择 2 MB 以内的 .xlsx 文件');
  const book = await createBook();
  try {
    await book.xlsx.load(await file.arrayBuffer());
  } catch {
    throw Error('无法读取，请检查文件是否损坏或加密');
  }
  return readSheets(book, target, picker);
}
export async function makeBook(records?: (string | number)[][]) {
  const book = await createBook();
  function sheet(name: string, header: string[], rows: (string | number)[][]) {
    const s = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    s.addRows([header, ...rows]);
    s.columns.forEach((c, i) => {
      c.width = header[i] === '抽取时间' ? 28 : 20;
    });
    if (header.includes('学号')) s.getColumn(header.indexOf('学号') + 1).numFmt = '@';
    s.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    s.getRow(1).eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D7D74' } };
    });
  }
  if (records) sheet('抽取记录', ['序号', '学号', '姓名', '奖品名称', '抽取时间'], records);
  else {
    sheet(
      '参与名单',
      ['学号', '姓名'],
      [
        ['001', '小宇'],
        ['002', '小雨'],
        ['003', '安安'],
      ],
    );
    sheet(
      '奖品设置',
      ['奖品名称', '数量', '权重'],
      [
        ['文具套装', 1, 10],
        ['星星贴纸', 5, 30],
        ['再接再厉', '不限', 60],
      ],
    );
  }
  return book;
}
export async function download(records?: (string | number)[][]) {
  const data = await (await makeBook(records)).xlsx.writeBuffer();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  link.download = records ? '抽取记录.xlsx' : '工具箱导入模板.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
