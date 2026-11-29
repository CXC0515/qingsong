import { defaultPool, type Pool } from '../../domain/classroomRewards';

export const mathPrizePreset = {
  id: 'builtin:math-classroom',
  name: '数学课堂奖励',
  pool: {
    ...defaultPool(),
    prizes: [
      { id: 'math-winter', name: '免寒假数学作业卡', quantity: 5, kind: 'voucher', tier: 'common' },
      { id: 'math-summer', name: '免暑假数学作业卡', quantity: 5, kind: 'voucher', tier: 'common' },
      { id: 'milk-tea', name: '奶茶×1', quantity: 5, kind: 'physical', tier: 'common' },
      { id: 'hidden-card', name: '隐藏卡', quantity: 5, kind: 'voucher', tier: 'common' },
      { id: 'small-gift', name: '小礼物×1', quantity: 5, kind: 'physical', tier: 'common' },
      { id: 'math-holiday', name: '免数学小长假作业卡', quantity: 10, kind: 'voucher', tier: 'common' },
      { id: 'math-paper', name: '免数学试卷1张（除周末）', quantity: 20, kind: 'voucher', tier: 'common' },
      { id: 'seat-change', name: '换座位卡（一周）', quantity: 15, kind: 'voucher', tier: 'common' },
    ],
    slotBindings: {
      ticket: 'math-winter',
      cherry: 'math-summer',
      'milk-tea': 'milk-tea',
      star: 'hidden-card',
      gift: 'small-gift',
      bookmark: 'math-holiday',
      pencil: 'math-paper',
      'seat-ticket': 'seat-change',
    },
  } satisfies Pool,
};
