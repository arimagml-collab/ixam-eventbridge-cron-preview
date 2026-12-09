# EventBridge Cron Preview for GitHub Actions

Review an AWS EventBridge Scheduler cron change before it ships. The action shows the next 12 local and UTC occurrences by default, and flags scheduled times that disappear or repeat when the clock changes. It writes to the GitHub Actions job summary. It does not contact AWS, need credentials, run the scheduled job, or leave a PR comment.

## Example: daily sales export in New York

Changing from 03:30 to 02:30 skips a day on the spring clock change.

| Schedule after the change | Expected result |
| --- | --- |
| 2027-03-13 02:30 local | 07:30 UTC |
| 2027-03-14 02:30 local | No run: local time does not exist |
| 2027-03-15 02:30 local | 06:30 UTC |

Run **Preview and test the example** from the Actions tab once the workflow is in a repository. It is manual, not scheduled. Open the workflow run's **Summary** to see both schedules. For an actual PR, call the action from a `pull_request` workflow step and pass the old/new cron expressions from your configuration. It does not read Terraform or CloudFormation automatically. Set `reference-time` only for deterministic tests.

- Required inputs: `cron` and `time-zone`; optional: `before-cron`, `before-time-zone`, `count` (1–30) and `reference-time` (UTC ISO timestamp).
- Use an IANA zone such as `America/New_York`. Preview window: 400 local calendar days including the reference date. The table omits skipped runs; warnings list the first six affected scheduled local times per schedule, even beyond the table.
- Supports six-field `cron(...)` with **one** of day-of-month/day-of-week set to `?`. Supports ordinary numbers, names, lists, non-wrapping ranges, and steps. It rejects `L`, `W`, `#`, wrapping ranges, and other expression types rather than giving misleading times.
- AWS says a repeated local time runs once. This tool flags that case without choosing the exact UTC occurrence. This is a wall-clock forecast, not a guarantee of invocation timing, retries, or flexible time windows. Time zone calculations use the runner's time zone database.

Local verification with Node.js 24: `node --test`. No third-party package dependencies.

[AWS EventBridge Scheduler rules](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#daylight-savings-time) · [iXam Cron Planner](https://www.ixam.net/en/tools/cron-planner/)
