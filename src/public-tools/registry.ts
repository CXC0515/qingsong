export const names = { picker: '随机点名', wheel: '幸运转盘', gacha: '惊喜扭蛋', lucky: '幸运摇摇乐' };
export type Tool = keyof typeof names;
export const keys = Object.keys(names) as Tool[];
const keywords = {
  picker: '名单 抽人 选人 抽签',
  wheel: '抽奖 选择 转盘',
  gacha: '抽奖 扭蛋机',
  lucky: '抽奖 摇奖机 图案',
};
export const matchTools = (q: string) =>
  keys.filter((k) => (names[k] + ' ' + keywords[k] + ' ' + k).includes(q.trim().toLowerCase()));
export function parseList(value: string) {
  return value
    .split(/[\n\r\t,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
