import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { runtimeConfig } from '../config/runtimeConfig';
import { getAuthDatabase } from '../database/authDatabase';

export const toolsOrigin = process.env.TOOLS_ORIGIN ? new URL(process.env.TOOLS_ORIGIN).origin : '';
const gateway = process.env.TOOLS_GATEWAY_KEY || '';
if (
  toolsOrigin &&
  (!process.env.TOOLS_ENTRY_SHA256?.match(/^[0-9a-f]{64}$/) ||
    gateway.length < 32 ||
    toolsOrigin === new URL(runtimeConfig.appUrl).origin ||
    (runtimeConfig.production && !toolsOrigin.startsWith('https://')))
)
  throw Error('TOOLS_CONFIG_INVALID');
export const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export const equals = (a: string, b: string) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
export const isTools = (headers: IncomingHttpHeaders) =>
  !!toolsOrigin && typeof headers['x-qs-tools'] === 'string' && equals(headers['x-qs-tools'], gateway);
export const siteOrigin = (headers: IncomingHttpHeaders) =>
  isTools(headers) ? toolsOrigin : new URL(runtimeConfig.appUrl).origin;
export const deviceContext = new AsyncLocalStorage<string>();
export const browserKey = runtimeConfig.production ? '__Host-qs-device' : 'qs-device';
export const cookieValue = (h: IncomingHttpHeaders, name: string) =>
  h.cookie
    ?.split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1) || '';
export function approvedDevice(h: IncomingHttpHeaders) {
  const token = cookieValue(h, browserKey);
  if (!token || !isTools(h)) return;
  return getAuthDatabase()
    .prepare('SELECT id,idle FROM app_devices WHERE credential=? AND revoked IS NULL AND expires>?')
    .get(digest(token), Date.now()) as { id: string; idle: number } | undefined;
}
export function sessionAllowed(
  headers: IncomingHttpHeaders,
  session: { session: { id: string }; user: { id: string } },
  touch = false,
) {
  if (!toolsOrigin) return true;
  const db = getAuthDatabase();
  const binding = db
    .prepare('SELECT device,active FROM app_device_sessions WHERE session_id=?')
    .get(session.session.id) as { device: string; active: number } | undefined;
  if (!isTools(headers))
    return !binding && !db.prepare('SELECT 1 FROM app_tools_only WHERE user_id=?').get(session.user.id);
  const device = approvedDevice(headers);
  if (!binding || !device || device.id !== binding.device || Date.now() - binding.active >= device.idle * 60000)
    return false;
  if (touch)
    db.prepare('UPDATE app_device_sessions SET active=? WHERE session_id=?').run(Date.now(), session.session.id);
  return true;
}
