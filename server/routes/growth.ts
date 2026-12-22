import { Router, type RequestHandler } from 'express';
import { ZodError } from 'zod';
import { idSchema } from '../schemas/classroomRewards';
import { activeClass, readGrowth, writeGrowth, writeSchema } from '../services/growth/service';
import { current, db, GrowthError } from '../services/growth/ledger';
import { RewardError } from '../services/classroom/classroomRewardsService';

const router = Router();
const handle: RequestHandler = (req, res, next) => {
  try {
    if (req.method === 'POST') {
      writeGrowth(writeSchema.parse(req.body));
      res.json({ saved: true });
    } else
      res
        .set('Cache-Control', 'no-store')
        .json(
          readGrowth(
            idSchema.parse(req.query.classId),
            idSchema.optional().parse(req.query.archive),
            req.query.projection === '1',
          ),
        );
  } catch (error) {
    if (error instanceof GrowthError || error instanceof RewardError)
      res.status(409).json({ message: error.message + '。未保存，请刷新核对。' });
    else if (error instanceof ZodError)
      res.status(422).json({ message: '输入不完整或门槛未递增，未保存，请检查后重试。' });
    else next(error);
  }
};
router.get('/growth/rules', (req, res, next) => {
  const id = idSchema.safeParse(req.query.classId);
  if (!id.success) {
    res.sendStatus(400);
    return;
  }
  try {
    activeClass(id.data);
    const s = db.transaction(() => current(id.data))();
    res.set('Cache-Control', 'no-store').json({ start: s.start, scores: JSON.parse(s.config).scores });
  } catch (error) {
    if (error instanceof GrowthError) res.status(404).json({ message: error.message });
    else next(error);
  }
});
router.get('/growth', handle);
router.post('/growth', handle);
export default router;
