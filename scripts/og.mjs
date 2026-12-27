// Renders public/og.jpg, the link preview image. Needs the dev server running.
import { createRequire } from 'node:module'; const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || new URL('../../flint3d/package.json', import.meta.url))('playwright');
const b = await chromium.launch({ args: ['--use-angle=metal','--enable-gpu'] }), p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto('http://' + (process.env.HOST || '127.0.0.1') + ':5198/?still'); await p.waitForSelector('body[data-ready]'); await p.addStyleTag({ content: 'form{display:none!important}' }); await p.waitForTimeout(300);
await p.evaluate(() => { const t = tiki; t.force({ yaw: -.55, pitch: -.08, blink: 0 }); t.step(.001); t.pose({ jaw: 0, round: 0, wide: 0 }); }); await p.screenshot({ path: 'public/og.jpg', type: 'jpeg', quality: 88 }); await b.close();
