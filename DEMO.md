# EventBridge cron preview

Reference: 2027-03-13T00:00:00.000Z

## Before: `cron(30 3 * * ? *)` in `America/New_York`

| Local date and time | Expected UTC / behavior |
| --- | --- |
| 2027-03-13 03:30 | 2027-03-13 08:30 UTC |
| 2027-03-14 03:30 | 2027-03-14 07:30 UTC |
| 2027-03-15 03:30 | 2027-03-15 07:30 UTC |

**Clock-change warnings (first six, up to 400 local days):**
- No affected local occurrence in this window.

Outside the preview: local dates on or after 2028-04-15.

## After: `cron(30 2 * * ? *)` in `America/New_York`

| Local date and time | Expected UTC / behavior |
| --- | --- |
| 2027-03-13 02:30 | 2027-03-13 07:30 UTC |
| 2027-03-15 02:30 | 2027-03-15 06:30 UTC |
| 2027-03-16 02:30 | 2027-03-16 06:30 UTC |

**Clock-change warnings (first six, up to 400 local days):**
- 2027-03-14 02:30: no run; the local clock skips this time.
- 2028-03-12 02:30: no run; the local clock skips this time.

Outside the preview: local dates on or after 2028-04-15.

Cron wall-clock preview, not delivery timing. No AWS connection or credentials required.
[iXam Cron Planner](https://www.ixam.net/en/tools/cron-planner/?utm_source=github&utm_medium=referral&utm_campaign=eventbridge_cron_preview) · [AWS EventBridge Scheduler rules](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html)
