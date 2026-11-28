import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import type { Activity } from '../../../src/domain/classroomRewards';

let assets: { script: string; style: string } | undefined;

export function renderClassroomRewardsHtml(activity: Activity) {
  if (!assets) {
    const entry = fileURLToPath(new URL('../../../src/features/classroom-rewards/offline.tsx', import.meta.url));
    const { outputFiles } = buildSync({
      entryPoints: [entry], bundle: true, write: false, outfile: 'offline.js',
      minify: true, jsx: 'automatic', target: 'es2020', define: { 'process.env.NODE_ENV': '"production"' },
    });
    assets = {
      script: outputFiles.find(file => file.path.endsWith('.js'))!.text.replace(/<\/script/gi, '<\\/script'),
      style: outputFiles.find(file => file.path.endsWith('.css'))!.text,
    };
  }
  const config = JSON.stringify(activity).replace(/</g, '\\u003c');
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>课堂奖励</title>'
    + '<style>' + assets.style + '</style></head><body><div id="qr-root"></div>'
    + '<script type="application/json" id="qr-activity">' + config + '</script>'
    + '<script>' + assets.script + '</script></body></html>';
}
