import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCron, preview } from '../preview.mjs';

const spring = Date.parse('2027-03-13T00:00:00Z');
const iso = (row) => row.instants.map(t => new Date(t).toISOString());

test('New York: AWS documents a skipped spring occurrence', () => {
  const r = preview('cron(30 2 * * ? *)', 'America/New_York', spring, 3);
  assert.deepEqual(r.runs.map(x => x.local), ['2027-03-13 02:30', '2027-03-15 02:30', '2027-03-16 02:30']);
  assert.deepEqual(iso(r.runs[0]), ['2027-03-13T07:30:00.000Z']);
  assert.deepEqual(iso(r.runs[1]), ['2027-03-15T06:30:00.000Z']);
  assert.ok(r.warnings.some(w => w.local === '2027-03-14 02:30' && w.kind === 'skip'));
});

test('New York: repeated time reported as one run without choosing a UTC occurrence', () => {
  const r = preview('cron(30 1 * * ? *)', 'America/New_York', Date.parse('2027-11-07T00:00:00Z'), 1);
  assert.equal(r.runs[0].local, '2027-11-07 01:30');
  assert.deepEqual(iso(r.runs[0]), ['2027-11-07T05:30:00.000Z','2027-11-07T06:30:00.000Z']);
  assert.deepEqual(r.warnings[0], {local:'2027-11-07 01:30', kind:'once'});
});

test('Tokyo: local schedule keeps the same UTC offset', () => {
  const result = preview('cron(30 2 * * ? *)', 'Asia/Tokyo', spring, 1);
  assert.deepEqual(iso(result.runs[0]), ['2027-03-13T17:30:00.000Z']);
  assert.deepEqual(result.warnings, []);
});

test('Lord Howe: detect a 30-minute gap', () => {
  const r = preview('cron(15 2 * * ? *)', 'Australia/Lord_Howe', Date.parse('2027-10-01T00:00:00Z'), 2);
  assert.ok(r.warnings.some(w => w.local === '2027-10-03 02:15' && w.kind === 'skip'));
});

test('AWS lists, weekday names, numeric weekdays, ranges, and steps', () => {
  const p = parseCron('cron(5,15 9-17/2 ? JAN,MAR MON-FRI 2027)');
  assert.deepEqual([...p.dow], [2,3,4,5,6]);
  assert.deepEqual([...p.hour], [9,11,13,15,17]);
  assert.deepEqual([...p.month], [1,3]);
  assert.equal(preview('cron(0 9 ? * 2 *)', 'UTC', spring, 1).runs[0].local, '2027-03-15 09:00');
});

test('unsupported syntax, invalid timezone and malformed inputs fail closed', () => {
  for (const e of ['rate(2 hours)','cron(0 2 L * ? *)','cron(0 2 ? * MON#2 *)','cron(60 2 * * ? *)','cron(0 22-2 * * ? *)','cron(*/0 2 * * ? *)','cron(0 2 * * MON *)','cron(0 2 * * ? *)\nextra']) {
    assert.throws(() => parseCron(e), {name:'Error'});
  }
  assert.throws(() => preview('cron(0 2 * * ? *)','Not/AZone',spring));
});

test('GitHub Action entrypoint writes a before/after Markdown job summary', () => {
  const dir=mkdtempSync(join(tmpdir(), 'cron-preview-'));
  try {
    const summary=join(dir,'summary.md');
    const env={...process.env,INPUT_CRON:'cron(30 2 * * ? *)','INPUT_BEFORE-CRON':'cron(30 3 * * ? *)',
      'INPUT_TIME-ZONE':'America/New_York','INPUT_REFERENCE-TIME':'2027-03-13T00:00:00Z',GITHUB_STEP_SUMMARY:summary};
    const proc=spawnSync(process.execPath,[fileURLToPath(new URL('../index.mjs',import.meta.url))],{encoding:'utf8',env});
    assert.equal(proc.status,0,proc.stderr);
    const markdown=readFileSync(summary,'utf8');
    assert.match(markdown,/## Before/);
    assert.match(markdown,/2027-03-14 03:30 \| 2027-03-14 07:30 UTC/);
    assert.match(markdown,/## After/);
    assert.match(markdown,/2027-03-14 02:30: no run/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
