import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importRoster, matchRoster } from './drawRoster';
const roster = [
  { id: 'a', studentNo: '01', name: '小夏' },
  { id: 'b', studentNo: '02', name: '小夏' },
  { id: 'c', studentNo: '03', name: '小林' },
];
test('额外抽奖只匹配本班学生，保留顺序并去重', async () => {
  const csv = new File(['学号,姓名\r\n3,小林\r\n01,小夏\r\n小林'], 'test.csv');
  assert.deepEqual(await importRoster(csv, roster), ['c', 'a']);
  assert.throws(() => matchRoster([['小夏']], roster));
  assert.throws(() => matchRoster([['01', '小林']], roster));
  assert.throws(() => matchRoster([['03'], ['04']], roster));
});
test('Excel 数字学号可以匹配带前导零的学号', async () => {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.addWorksheet().addRows([
    ['学号', '姓名'],
    [2, '小夏'],
  ]);
  const file = new File([await book.xlsx.writeBuffer()], 'test.xlsx');
  assert.deepEqual(await importRoster(file, roster), ['b']);
});
