import { isIP } from 'node:net';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { fromNodeHeaders } from 'better-auth/node';
import { authFor } from '../auth/auth';
import {
  approvedDevice,
  browserKey,
  cookieValue,
  deviceContext,
  digest,
  equals,
  isTools,
  toolsOrigin,
  sessionAllowed,
} from '../auth/sites';
import { getAuthDatabase } from '../database/authDatabase';
import { runtimeConfig } from '../config/runtimeConfig';
import { requireSameOriginMutation } from '../middleware/csrf';
import { requireOwner } from '../middleware/authenticated';

const db = getAuthDatabase();
const minute = 60000,
  lifetime = 180 * 86400000;
const random = () => randomBytes(32).toString('hex');
const options = { secure: runtimeConfig.production, httpOnly: true, sameSite: 'strict' as const, path: '/' };
const denied = (res: Response) => res.status(403).json({ code: 'DEVICE_REQUIRED' });
function permit(res: Response, id: string) {
  const value = random();
  db.prepare('UPDATE app_devices SET permit=?,until=? WHERE id=?').run(digest(value), Date.now() + 5 * minute, id);
  res.cookie('qs-entry', value, { ...options, maxAge: 5 * minute });
  return res.json({ ready: true });
}
export const devices = express.Router();
devices.use(
  (req, res, next) => {
    if (!isTools(req.headers)) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store');
    return requireSameOriginMutation(req, res, next);
  },
  express.json({ limit: '1kb' }),
);
devices.post(
  '/enter',
  rateLimit({ windowMs: minute, limit: 12, standardHeaders: true, legacyHeaders: false }),
  (req, res) => {
    const command = req.body?.command;
    if (
      typeof command !== 'string' ||
      !equals(digest(command.trim().toLowerCase()), process.env.TOOLS_ENTRY_SHA256 || '')
    )
      return res.sendStatus(404);
    const current = approvedDevice(req.headers);
    if (current) return permit(res, current.id);
    const secret = random(),
      code = String(randomInt(10000000, 100000000));
    db.prepare('DELETE FROM app_device_requests WHERE expires<=? OR proof=?').run(
      Date.now(),
      digest(cookieValue(req.headers, 'qs-pair')),
    );
    db.prepare('INSERT INTO app_device_requests(id,proof,code,expires) VALUES(?,?,?,?)').run(
      randomUUID(),
      digest(secret),
      digest(code),
      Date.now() + 10 * minute,
    );
    res.cookie('qs-pair', secret, { ...options, maxAge: 10 * minute });
    res.json({ code });
  },
);
devices.post('/claim', (req, res) => {
  const proof = digest(cookieValue(req.headers, 'qs-pair'));
  const row = db
    .prepare('SELECT * FROM app_device_requests WHERE proof=? AND expires>?')
    .get(proof, Date.now()) as
    | { id: string; name: string; idle: number; approved_by: string; rejected: number }
    | undefined;
  if (!row || row.rejected) return res.sendStatus(404);
  if (!row.approved_by) return res.json({ ready: false });
  const token = random(),
    now = Date.now();
  db.transaction(() => {
    db.prepare(
      'INSERT INTO app_devices(id,credential,name,idle,approved_by,created,expires) VALUES (?,?,?,?,?,?,?)',
    ).run(row.id, digest(token), row.name, row.idle, row.approved_by, now, now + lifetime);
    db.prepare('DELETE FROM app_device_requests WHERE proof=?').run(proof);
  })();
  res.clearCookie('qs-pair', options);
  res.cookie(browserKey, token, { ...options, maxAge: lifetime });
  return permit(res, row.id);
});
devices.all('/status', async (req, res) => {
  const device = approvedDevice(req.headers);
  const session = device && (await authFor(req.headers).api.getSession({ headers: fromNodeHeaders(req.headers) }));
  const signedIn =
    !!session &&
    sessionAllowed(req.headers, session, req.method === 'POST') &&
    !!db.prepare("SELECT 1 FROM app_workspace_members WHERE user_id=? AND status='active'").get(session.user.id);
  res.json({ signedIn, idle: signedIn ? device?.idle : undefined });
});

export function siteGuard(req: Request, res: Response, next: NextFunction) {
  if (req.headers['x-qs-tools'] !== undefined && !isTools(req.headers)) return denied(res);
  if (!isTools(req.headers)) return next();
  // The gateway overwrites this header with the TCP peer address.
  const peer = req.headers['x-qs-client'];
  if (typeof peer === 'string' && isIP(peer)) {
    req.headers['x-real-ip'] = peer;
    req.headers['x-forwarded-for'] = peer;
  }
  delete req.headers['cf-connecting-ip'];
  res.set('Cache-Control', 'no-store');
  if (req.headers.origin && req.headers.origin !== toolsOrigin) return denied(res);
  if (req.headers['sec-fetch-site'] === 'cross-site') return denied(res);
  const path = req.path;
  if (path === '/api/register' || path.startsWith('/api/devices/') || path === '/api/auth/reset-password')
    return next();
  if (/^\/api\/(admin|assistant\/manage)(\/|$)/i.test(path)) return denied(res);
  const device = approvedDevice(req.headers);
  if (!device) return denied(res);
  if (/^\/api\/auth(\/|$)/i.test(path)) {
    if (path === '/api/auth/sign-in/email' && req.method === 'POST') {
      const proof = digest(cookieValue(req.headers, 'qs-entry'));
      if (
        !db
          .prepare('SELECT 1 FROM app_devices WHERE id=? AND permit=? AND until>?')
          .get(device.id, proof, Date.now())
      )
        return denied(res);
      return deviceContext.run(device.id, next);
    }
    if (path !== '/api/auth/sign-out') return denied(res);
  }
  next();
}

export const deviceAdmin = express.Router();
deviceAdmin.use(requireOwner, (req, res, next) => {
  if (!toolsOrigin || isTools(req.headers)) return res.sendStatus(404);
  res.set('Cache-Control', 'no-store');
  next();
});
deviceAdmin.get('/', (_req, res) => {
  const list = db
    .prepare(
      'SELECT d.id,d.name,d.idle,d.created,d.expires,d.revoked,(SELECT MAX(active) FROM app_device_sessions s WHERE s.device=d.id) AS last FROM app_devices d ORDER BY d.created DESC',
    )
    .all();
  const accounts = db
    .prepare(
      "SELECT u.id,u.name,u.email,(a.user_id IS NOT NULL) AS restricted FROM user u JOIN app_workspace_members m ON u.id=m.user_id LEFT JOIN app_tools_only a ON a.user_id=u.id WHERE m.role='teacher'",
    )
    .all();
  const requests = db
    .prepare('SELECT id,expires FROM app_device_requests WHERE expires>? AND approved_by IS NULL AND rejected=0')
    .all(Date.now());
  res.json({ list, accounts, requests });
});
deviceAdmin.post('/approve', rateLimit({ windowMs: minute, limit: 15, legacyHeaders: false }), (req, res) => {
  const { code, name, idle } = req.body ?? {};
  if (
    typeof code !== 'string' ||
    !/^\d{8}$/.test(code) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 60 ||
    ![15, 60].includes(idle)
  )
    return res.sendStatus(400);
  const result = db
    .prepare(
      'UPDATE app_device_requests SET name=?,idle=?,approved_by=? WHERE code=? AND approved_by IS NULL AND rejected=0 AND expires>?',
    )
    .run(name.trim(), idle, res.locals.authSession.user.id, digest(code), Date.now());
  res.sendStatus(result.changes ? 204 : 409);
});
deviceAdmin.post('/reject', (req, res) => {
  const result = db
    .prepare('UPDATE app_device_requests SET rejected=1 WHERE id=? AND approved_by IS NULL')
    .run(String(req.body?.id));
  res.sendStatus(result.changes ? 204 : 404);
});
deviceAdmin.post('/revoke', (req, res) => {
  const id = String(req.body?.id);
  const changes = db.transaction(() => {
    const result = db
      .prepare('UPDATE app_devices SET revoked=?,revoked_by=?,permit=NULL WHERE id=? AND revoked IS NULL')
      .run(Date.now(), res.locals.authSession.user.id, id);
    db.prepare('DELETE FROM session WHERE id IN (SELECT session_id FROM app_device_sessions WHERE device=?)').run(
      id,
    );
    return result.changes;
  })();
  res.sendStatus(changes ? 204 : 404);
});
deviceAdmin.post('/access', (req, res) => {
  const { id, restricted } = req.body ?? {};
  if (
    typeof id !== 'string' ||
    typeof restricted !== 'boolean' ||
    !db.prepare("SELECT 1 FROM app_workspace_members WHERE user_id=? AND role='teacher'").get(id)
  )
    return res.sendStatus(400);
  db.transaction(() => {
    if (restricted) {
      db.prepare('INSERT OR IGNORE INTO app_tools_only VALUES (?)').run(id);
      db.prepare(
        'DELETE FROM session WHERE userId=? AND id NOT IN (SELECT session_id FROM app_device_sessions)',
      ).run(id);
    } else db.prepare('DELETE FROM app_tools_only WHERE user_id=?').run(id);
  })();
  res.sendStatus(204);
});
