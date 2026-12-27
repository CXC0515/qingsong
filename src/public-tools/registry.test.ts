import test from 'node:test';
import assert from 'node:assert/strict';
import { matchTools,parseList } from './registry';

test('local search and names pasted from spreadsheets preserve duplicates',()=>{
  assert.deepEqual(matchTools(' 抽奖 '), ['wheel','gacha','lucky']);
  assert.deepEqual(matchTools('点名'), ['picker']);
  assert.deepEqual(matchTools('不存在的选项'), []);
  assert.deepEqual(parseList('小米\r\n小米\t  小满，安安、天天; '), ['小米','小米','小满','安安','天天']);
});
