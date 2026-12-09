const DAY = 86_400_000;
const MINUTE = 60_000;
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const DAYS = 'SUN MON TUE WED THU FRI SAT'.split(' ');

// A deliberately bounded subset of AWS Scheduler's syntax. Reject anything
// we cannot preview accurately, instead of treating it as a Unix cron.
function field(raw, lo, hi, names = []) {
  function number(token) {
    const index = names.indexOf(token);
    const n = index >= 0 ? lo + index : /^\d+$/.test(token) ? Number(token) : NaN;
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error('Invalid or unsupported cron field');
    return n;
  }
  const result = new Set();
  for (const part of raw.split(',')) {
    const [base, stride, extra] = part.split('/');
    const step = stride === undefined ? 1 : /^\d+$/.test(stride) ? Number(stride) : NaN;
    if (extra !== undefined || !Number.isInteger(step) || step < 1 || step > hi - lo + 1) {
      throw new Error('Invalid or unsupported cron step');
    }
    const bounds = base.split('-');
    if (bounds.length > 2) throw new Error('Invalid cron range');
    const start = base === '*' ? lo : number(bounds[0]);
    const end = base === '*' ? hi : bounds.length === 2 ? number(bounds[1]) : stride ? hi : start;
    if (start > end) throw new Error('Wrapping cron ranges are not supported');
    for (let i = start; i <= end; i += step) result.add(i);
  }
  return result;
}

export function parseCron(expression) {
  const m = /^cron\(([^()\r\n]{1,160})\)$/i.exec(expression.trim());
  if (!m) throw new Error('Expected AWS EventBridge Scheduler cron(...) syntax');
  const [min, hour, dom, month, dow, year, ...rest] = m[1].trim().toUpperCase().split(/\s+/);
  if (rest.length || !year || (dom === '?') === (dow === '?')) {
    throw new Error('Expected six fields and exactly one ? in day-of-month or day-of-week');
  }
  return {
    minute: field(min, 0, 59), hour: field(hour, 0, 23),
    dom: dom === '?' ? null : field(dom, 1, 31), month: field(month, 1, 12, MONTHS),
    dow: dow === '?' ? null : field(dow, 1, 7, DAYS), year: field(year, 1970, 2199)
  };
}

const isoMinute = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
const utc = (t) => isoMinute(t) + ' UTC';

export function preview(expression, timezone, reference, count = 12) {
  const spec = parseCron(expression);
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]{0,79}$/.test(timezone)) throw new Error('Expected an IANA time zone');
  const formatter = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23', timeZone: timezone
  });
  if (!Number.isFinite(reference) || new Date(reference).getUTCFullYear() < 2000 ||
      new Date(reference).getUTCFullYear() > 2199) throw new Error('Reference must be between 2000 and 2199');
  if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error('Count must be 1–30');
  function wallTime(epoch) {
    const parts = Object.fromEntries(formatter.formatToParts(epoch).map(p => [p.type, Number(p.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  }
  const initialWall = wallTime(reference);
  const start = Math.floor(initialWall / DAY) * DAY;
  const runs = [];
  const warnings = [];
  const localMinutes = [...spec.hour].flatMap(h => [...spec.minute].map(m => 60 * h + m)).sort((a, b) => a - b);
  for (let day = start; day < start + 400 * DAY; day += DAY) {
    const date = new Date(day);
    if (!spec.year.has(date.getUTCFullYear()) || !spec.month.has(date.getUTCMonth() + 1) ||
        (spec.dom && !spec.dom.has(date.getUTCDate())) || (spec.dow && !spec.dow.has(date.getUTCDay() + 1))) continue;
    // Sample both sides of the local day's possible UTC range to find offsets,
    // then round-trip each candidate. This handles gaps and folds, including
    // non-hour changes such as Australia/Lord_Howe.
    const offsets = new Set();
    for (let t = day - 36 * 3_600_000; t <= day + 60 * 3_600_000; t += 6 * 3_600_000) offsets.add(wallTime(t) - t);
    if (runs.length >= count && warnings.length >= 6) break;
    if (runs.length >= count && offsets.size === 1) continue;
    for (const minute of localMinutes) {
      const wall = day + minute * MINUTE;
      const instants = [...offsets].map(o => wall - o).filter(t => wallTime(t) === wall).sort((a, b) => a - b);
      const local = isoMinute(wall);
      if (instants.length === 0) {
        if (wall > initialWall && warnings.length < 6) warnings.push({ local, kind: 'skip' });
        continue;
      }
      if (instants.every(t => t <= reference)) continue;
      if (instants.length > 1 && warnings.length < 6) warnings.push({ local, kind: 'once' });
      if (runs.length < count) runs.push({ local, instants });
      if (runs.length >= count && (offsets.size === 1 || warnings.length >= 6)) break;
    }
  }
  return { runs, warnings, endLocal: isoMinute(start + 400 * DAY).slice(0, 10) };
}

export function report({ before, beforeZone, after, zone, reference, count }) {
  const summaries = [['After', after, zone]];
  if (before) summaries.unshift(['Before', before, beforeZone || zone]);
  const parts = summaries.map(([heading, expr, tz]) => {
    const data = preview(expr, tz, reference, count);
    const rows = data.runs.map(({local, instants}) => {
      const t = instants.length === 1 ? utc(instants[0]) : 'One run across repeated hour; UTC occurrence not assumed';
      return '| ' + local + ' | ' + t + ' |';
    });
    const warnings = data.warnings.map(({local, kind}) =>
      '- ' + local + (kind === 'skip' ? ': no run; the local clock skips this time.' :
        ': clock repeats this time; AWS documents one run, not which UTC occurrence.'));
    const horizon = 'Outside the preview: local dates on or after ' + data.endLocal + '.';
    return ['## ' + heading + ': `' + expr + '` in `' + tz + '`', '',
      '| Local date and time | Expected UTC / behavior |', '| --- | --- |',
      ...(rows.length ? rows : ['| — | No upcoming occurrence within the preview window |']), '',
      '**Clock-change warnings (first six, up to 400 local days):**',
      ...(warnings.length ? warnings : ['- No affected local occurrence in this window.']), '', horizon].join('\n');
  });
  return ['# EventBridge cron preview', '', 'Reference: ' + new Date(reference).toISOString(), '',
    ...parts.flatMap(p => [p, '']),
    'Cron wall-clock preview, not delivery timing. No AWS connection or credentials required.',
    '[iXam Cron Planner](https://www.ixam.net/en/tools/cron-planner/?utm_source=github&utm_medium=referral&utm_campaign=eventbridge_cron_preview) · [AWS EventBridge Scheduler rules](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html)', ''].join('\n');
}
