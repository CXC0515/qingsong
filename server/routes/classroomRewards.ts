import {saveGift} from '../services/growth/inventory'; import {GrowthError} from '../services/growth/ledger';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { renderClassroomRewardsHtml } from '../services/classroom/classroomRewardsHtml';
import { rewardStore } from '../repositories/classroomRewardsRepository';
import { activitySchema, catalogueSchema, dateSchema, idSchema, importSchema, nameSchema, noteSchema, poolSchema } from '../schemas/classroomRewards';
import { changeReward, createActivity, drawOnline, endOnline, finishOnline, getActivityDetail, importRounds, savePackage, RewardError } from '../services/classroom/classroomRewardsService';

const router = Router();
const base = '/classroom-rewards';
const read = (run: (req: Request, res: Response) => unknown) => (req: Request, res: Response) => {
  try { res.json(run(req, res)); }
  catch (error) {
    if(error instanceof GrowthError){res.status(409).json({message:error.message+'。本次未保存。'});return;}
    if (error instanceof RewardError) { res.status(error.status).json({ message: error.message }); return; }
    if (error instanceof z.ZodError) {
      res.status(422).json({ message: '输入或文件格式无效，本次未保存。请检查配置或重新选择青松导出的记录。' });
      return;
    }
    throw error;
  }
};

router.get(base + '/packages', read(() => rewardStore.packages()));
router.post(base + '/packages', read(req => savePackage(z.object({
  id: idSchema, name: nameSchema, pool: poolSchema, revision: z.number().int().nonnegative(),
}).parse(req.body))));
router.get(base + '/catalogue', read(() => rewardStore.catalogue()));
router.post(base + '/catalogue', read(req => {
  const prize = catalogueSchema.parse(req.body);
  rewardStore.transaction(()=>saveGift(prize));
  return prize;
}));
router.get(base + '/activities', read(req => rewardStore.activities(
  idSchema.optional().parse(req.query.classId) ?? '',
  dateSchema.optional().parse(req.query.from) ?? '0000-01-01',
  dateSchema.optional().parse(req.query.to) ?? '9999-12-31',
)));
router.post(base + '/activities', read(req => createActivity(activitySchema.parse(req.body))));
router.get(base + '/activities/:id', read(req => getActivityDetail(idSchema.parse(req.params.id))));
router.get(base + '/activities/:id/html', (req, res) => {
  const id = idSchema.safeParse(req.params.id);
  const activity = id.success && rewardStore.activity(id.data);
  if (!activity || activity.source !== 'offline') {
    res.status(404).json({ message: '当前工作区找不到这份离线工具包。' });
    return;
  }
  res.set('Cache-Control', 'no-store').attachment('classroom-rewards.html').type('html').send(renderClassroomRewardsHtml(activity));
});
router.post(base + '/activities/:id/draw', read(req => {
  const { id, after } = z.object({ id: idSchema, after: z.number().int().nonnegative() }).parse(req.body);
  return drawOnline(idSchema.parse(req.params.id), id, after);
}));
router.post(base + '/activities/:id/finish', read(req => {
  const { id, cancel } = z.object({ id: idSchema, cancel: z.boolean() }).parse(req.body);
  return finishOnline(idSchema.parse(req.params.id), id, cancel);
}));
router.post(base + '/activities/:id/end', read(req => endOnline(idSchema.parse(req.params.id))));
router.post(base + '/import/preview', read(req => importRounds(importSchema.parse(req.body), false)));
router.post(base + '/import', read(req => importRounds(importSchema.parse(req.body), true)));
router.get(base + '/students/:id', read(req => rewardStore.rewards('student', idSchema.parse(req.params.id))));
router.post(base + '/rewards/:id', read(req => {
  const { id, action, note, expectedEvent } = z.object({
    id: idSchema, action: z.enum(['redeem', 'undo', 'revoke']), note: noteSchema, expectedEvent: idSchema.nullable(),
  }).parse(req.body);
  return changeReward(idSchema.parse(req.params.id), id, action, note, expectedEvent);
}));

export default router;
