import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { readFile, readSheets, makeBook } from './workbook';
import { available, item, parseRoster, resultRows, stagePool, stockLeft, validateItems } from './draw';
import { distribution, type Round } from '../domain/classroomRewards';
test('real two-sheet template round trip and picker ignores prizes', async () => {
  const book = await makeBook();
  const file = new File([await book.xlsx.writeBuffer()], '抽奖.xlsx');
  const result = await readFile(file, 'prizes', false);
  assert.equal(parseRoster(result.roster!)[0].studentNo, '001');
  assert.deepEqual(result.items?.[0], item('文具套装', '1', '10'));
  assert.equal((await readFile(file, 'people', true)).items, undefined);
});
test('columns by label, missing numbers, same names and blanks', () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('学生').addRows([['班级', '姓名', '学号'], ['三', '小雨', '007'], [], ['二', '小雨']]);
  const roster = parseRoster(readSheets(book, 'people', false).roster!);
  assert.deepEqual(
    roster.map((p) => [p.name, p.studentNo]),
    [
      ['小雨', '007'],
      ['小雨', ''],
    ],
  );
  assert.equal(available(roster, false, [{ studentId: '1' } as Round])[0].id, '2');
});
test('single column without heading and separate prize import', () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Sheet1').addRows([['礼物'], ['文具']]);
  assert.deepEqual(readSheets(book, 'prizes', false).items, [item('礼物'), item('文具')]);
  assert.throws(() => readSheets(book, 'both', false), /标明/);
});
test('bad file, invalid stock and weights rejected', async () => {
  await assert.rejects(readFile(new File(['oops'], 'bad.xlsx'), 'both', false), /无法读取/);
  await assert.rejects(readFile(new File(['oops'], 'bad.xls'), 'both', false), /xlsx/);
  assert.match(validateItems([item('礼物', '-1')], 40), /数量/);
  assert.match(validateItems([item('礼物', '', '0')], 40), /权重/);
  assert.match(validateItems(Array(14).fill(item('a')), 13), /13/);
});
test('stock and probability independent, sold out, no replacement and empty roster', () => {
  const items = [item('a', '1', '3'), item('b', '不限', '1')];
  const round = { prize: { id: '0' } } as Round;
  const before = stockLeft(items, [], true);
  assert.deepEqual(before, [1, Infinity]);
  assert.deepEqual(stockLeft(items, [], false), [1, 1]);
  for (const game of ['slot', 'wheel', 'gashapon'] as const) {
    assert.deepEqual(
      distribution(stagePool(items, before, 2, false), [], game).map((p) => p.probability),
      [0.75, 0.25],
    );
    assert.deepEqual(
      distribution(stagePool(items, stockLeft(items, [round], true), 1, false), [], game).map(
        (p) => p.probability,
      ),
      [1],
    );
    assert.equal(distribution(stagePool(items, before, 0, false), [], game).length, 0);
  }
});
test('large rosters preserve equal per-person probability under symbol limit', () => {
  const entries = distribution(stagePool([], [], 87, true), [], 'slot');
  assert.equal(entries.length, 12);
  entries.forEach((e, i) => assert.ok(Math.abs(e.probability / Math.ceil((87 - i) / 12) - 1 / 87) < 1e-10));
});
test('export keeps names and prize values separate and as plain strings', async () => {
  const r = { studentId: '1', sequence: 1, drawnAt: new Date().toISOString(), prize: { id: '0' } } as Round;
  const rows = resultRows([r], parseRoster('学号\t姓名\n001\t小雨'), [item('=1+1')]);
  assert.deepEqual(rows[0].slice(0, 4), [1, '001', '小雨', '=1+1']);
  const book = await makeBook(rows);
  assert.equal(book.worksheets[0].getCell('D2').type, ExcelJS.ValueType.String);
});
test('Excel custom zero format and manual additions after import', () => {
  const book = new ExcelJS.Workbook();
  const s = book.addWorksheet('参与名单');
  s.addRows([
    ['姓名', '学号'],
    ['小雨', 7],
  ]);
  s.getCell('B2').numFmt = '000';
  const { roster } = readSheets(book, 'people', true);
  assert.deepEqual(
    parseRoster(roster + '\n小宇').map((p) => [p.name, p.studentNo]),
    [
      ['小雨', '007'],
      ['小宇', ''],
    ],
  );
});
