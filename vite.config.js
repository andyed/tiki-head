import { spawn, execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite';

const FIRST = ['Daniel', 'Ralph', 'Fred', 'Rocko (English (UK))', 'Grandpa (English (UK))', 'Moira', 'Tessa', 'Rishi', 'Karen', 'Samantha', 'Whisper', 'Zarvox'];
let cached;
const listVoices = () => cached ??= new Promise((ok) => execFile('say', ['-v', '?'], (err, out) => {
  const all = err ? [] : out.split('\n').map((l) => l.match(/^(.+?)\s+en_[A-Z]{2}\s/)?.[1].trim()).filter(Boolean);
  ok(FIRST.filter((v) => all.some((a) => a === v || a.startsWith(v + ' ('))));
}));
async function speak(text, voice) {
  const dir = await mkdtemp(join(tmpdir(), 'tiki-')), wav = join(dir, 'a.wav');
  try {
    // Text goes in on stdin, never on a command line. Playback is slowed to 0.8x, so ask for faster speech.
    await new Promise((ok, no) => { const p = spawn('say', ['-v', voice, '-r', '205', '-o', wav, '--data-format=LEI16@22050', '-f', '-']); let e = ''; p.stderr.on('data', (d) => e += d); p.on('error', no); p.on('close', (c) => c ? no(new Error(e || 'say failed')) : ok()); p.stdin.end(text.replace(/\[\[|\]\]/g, '')); });
    return await readFile(wav);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
async function api(req, res, next) {
  const fail = (code, msg) => { res.statusCode = code; res.end(msg); };
  if (req.url === '/voices') { const v = await listVoices(); if (!v.length) return fail(501, 'No system voices here.'); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(v)); }
  if (req.url === '/say' && req.method === 'POST') {
    if (!/^application\/json/.test(req.headers['content-type'] ?? '')) return fail(415, 'Send JSON.'); // forces a CORS preflight on other sites
    let body = ''; for await (const c of req) { body += c; if (body.length > 4000) return fail(413, 'That is too long.'); }
    try { const { text, voice } = JSON.parse(body), v = await listVoices(); if (typeof text !== 'string' || !text.trim() || text.length > 800) return fail(400, 'Between 1 and 800 characters, please.');
      const wav = await speak(text, v.includes(voice) ? voice : v[0]); res.setHeader('content-type', 'audio/wav'); return res.end(wav); } catch (e) { return fail(500, e.message); }
  }
  next();
}
const voice = { name: 'say-voice', configureServer: (s) => { s.middlewares.use('/api', api); }, configurePreviewServer: (s) => { s.middlewares.use('/api', api); } };
export default defineConfig({ base: './', plugins: [voice], server: { port: 5198, strictPort: true }, preview: { port: 5199, strictPort: true }, build: { chunkSizeWarningLimit: 900 } });
