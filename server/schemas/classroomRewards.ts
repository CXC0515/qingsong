import { z } from 'zod';
import { games, maxStudentDraws, slotSymbols, tiers } from '../../src/domain/classroomRewards';

export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const nameSchema = z.string().trim().min(1).max(120);
export const noteSchema = z.string().trim().max(500);
const slotSymbolSchema = z.enum(Object.keys(slotSymbols) as Array<keyof typeof slotSymbols>);
const tierSchema = z.enum(tiers.map(tier => tier.id));
export const gameSchema = z.enum(Object.keys(games) as Array<keyof typeof games>);
export const dateSchema = z.iso.date();
export const prizeSchema = z.object({
  id: idSchema,
  name: nameSchema,
  kind: z.enum(['physical', 'voucher', 'none']),
  tier: tierSchema,
});
export const catalogueSchema = prizeSchema.extend({ kind: z.enum(['physical', 'voucher']) });
export const poolSchema = z.object({
  prizes: z.array(catalogueSchema.extend({ quantity: z.number().int().min(0).max(10000) })).max(150),
  weights: z.record(tierSchema, z.number().int().min(0).max(1000)),
  thanks: z.number().int().min(0).max(10000),
  maxWins: z.number().int().min(1).max(20),
  slotBindings: z.partialRecord(slotSymbolSchema, idSchema),
}).superRefine((pool, context) => {
  const ids = new Set(pool.prizes.map(prize => prize.id));
  const bound = Object.values(pool.slotBindings);
  if (ids.has('thanks') || ids.size !== pool.prizes.length || bound.some(id => !ids.has(id))
      || bound.length !== new Set(bound).size
      || (pool.slotBindings['seven-red'] && pool.prizes.find(prize => prize.id === pool.slotBindings['seven-red'])?.tier !== 'gold')) {
    context.addIssue({ code: 'custom', message: '奖品编号或图案配对重复，请检查本场配置。' });
  }
});
export const activitySchema = z.object({
  useTickets: z.boolean().optional(),
  id: idSchema, source: z.enum(['online', 'offline']), classId: idSchema, name: nameSchema,
  date: dateSchema, reason: noteSchema, game: gameSchema, pool: poolSchema,
  participantIds: z.array(idSchema).min(1).max(300).refine(ids => new Set(ids).size === ids.length),
  passes: z.number().int().min(1).max(maxStudentDraws),
  drawCounts: z.record(idSchema, z.number().int().min(1).max(maxStudentDraws)).optional(),
}).refine(({ participantIds, drawCounts }) => !drawCounts || Object.keys(drawCounts).every(id => participantIds.includes(id)));
export const roundSchema = z.object({
  id: idSchema, sequence: z.number().int().positive(), studentId: idSchema, prize: prizeSchema,
  drawnAt: z.iso.datetime(), slotSymbol: slotSymbolSchema.optional(), resolvedAt: z.iso.datetime(),
  outcome: z.enum(['won', 'thanks', 'cancelled']),
});
export const importSchema = z.object({
  format: z.literal('qingsong-classroom-rewards'), version: z.literal(1),
  kitId: idSchema, activityId: idSchema, classId: idSchema, game: gameSchema,
  exportedAt: z.iso.datetime(), rounds: z.array(z.unknown()).min(1).max(10000),
});
