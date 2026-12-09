import { appendFileSync } from 'node:fs';
import { report } from './preview.mjs';

try {
  const input = (key) => (process.env['INPUT_' + key.toUpperCase()] || '').trim();
  const iso = input('reference-time');
  if (iso && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(iso)) {
    throw new Error('Reference time must be a UTC ISO timestamp');
  }
  const reference = iso ? Date.parse(iso) : Date.now();
  if (iso && Number.isFinite(reference) &&
      new Date(reference).toISOString() !== (iso.includes('.') ? iso : iso.replace('Z', '.000Z'))) {
    throw new Error('Reference time must be a valid calendar timestamp');
  }
  const text = report({
    before: input('before-cron'), beforeZone: input('before-time-zone'),
    after: input('cron'), zone: input('time-zone'),
    reference, count: Number(input('count') || 12)
  });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  else process.stdout.write(text);
} catch (e) {
  // Avoid treating user inputs as GitHub workflow commands.
  console.error('Cron preview failed:', String(e?.message || 'Unknown error').replace(/[\r\n]+/g, ' '));
  process.exitCode = 1;
}
