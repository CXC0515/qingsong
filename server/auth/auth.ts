import type { IncomingHttpHeaders } from 'node:http';
import { createHmac } from 'node:crypto';
import { deviceContext, isTools, toolsOrigin } from './sites';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { betterAuth } from 'better-auth';
import type { BetterAuthOptions } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { getAuthDatabase } from '../database/authDatabase';
import { runtimeConfig } from '../config/runtimeConfig';
import { recordPasswordResetUrl } from './passwordResetCapture';

const authOptions = {
  appName: '教师工作台',
  database: getAuthDatabase(),
  baseURL: runtimeConfig.appUrl,
  secret: runtimeConfig.authSecret,
  trustedOrigins: [new URL(runtimeConfig.appUrl).origin],
  databaseHooks: {
    session: {
      create: {
        before: async (session) => {
          if (
            toolsOrigin &&
            getAuthDatabase().prepare('SELECT 1 FROM app_tools_only WHERE user_id=?').get(session.userId)
          )
            return false;
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 30 * 60,
    sendResetPassword: async ({ url }) => recordPasswordResetUrl(url),
    revokeSessionsOnPasswordReset: true,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: { enabled: false },
  },
  advanced: {
    useSecureCookies: runtimeConfig.production,
    cookiePrefix: 'demo_teacher',
    ipAddress: {
      ipAddressHeaders: ['cf-connecting-ip', 'x-real-ip'],
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      '/sign-in/email': { window: 60, max: 8 },
      '/forget-password': { window: 300, max: 3 },
    },
  },
} satisfies BetterAuthOptions;

export const auth = betterAuth(authOptions);

const toolsAuth = toolsOrigin
  ? betterAuth({
      ...authOptions,
      baseURL: toolsOrigin,
      trustedOrigins: [toolsOrigin],
      secret: createHmac('sha256', runtimeConfig.authSecret).update('tools-session-v1').digest('hex'),
      advanced: { ...authOptions.advanced, cookiePrefix: 'tools_teacher' },
      databaseHooks: {
        session: {
          create: {
            before: async () => (deviceContext.getStore() ? undefined : false),
            after: async (session) => {
              const device = deviceContext.getStore();
              if (!device) throw Error('DEVICE_REQUIRED');
              const db = getAuthDatabase();
              db.transaction(() => {
                db.prepare('INSERT INTO app_device_sessions(session_id,device,active) VALUES(?,?,?)').run(
                  session.id,
                  device,
                  Date.now(),
                );
                db.prepare('UPDATE app_devices SET permit=NULL WHERE id=?').run(device);
              })();
            },
          },
        },
      },
    })
  : undefined;
export const invitationAuth = toolsAuth ?? auth;
export const authFor = (headers: IncomingHttpHeaders) => (toolsAuth && isTools(headers) ? toolsAuth : auth);

export const initializeAuth = async () => {
  const migrations = await getMigrations(authOptions);
  await migrations.runMigrations();
};
