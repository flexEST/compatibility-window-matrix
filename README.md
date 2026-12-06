# Compatibility Window Matrix

Find a rollout window while old and new app versions, SDKs, and platform constraints still overlap. When they do not overlap, see exactly which requirement is uncovered on each date range.

## Try it

Requires Node.js 20 or later. No packages to install.

```sh
npm run demo
npm test
```

The synthetic example finds February 10–20, 2027 as the common support window and recommends February 10–14 for a five-day rollout. It also explains why earlier dates miss the new app and why later dates no longer support the old app. The two SDK releases touch on adjacent days, so switching SDKs on February 15 does not create a gap.

## Your rollout

```sh
node matrix.mjs my-rollout.json
```

Copy [the example](examples/rollout.json) and set:

| Field | Meaning |
| --- | --- |
| `horizon.from`, `horizon.through` | Start and end of the period to examine. |
| `minDays` | Minimum number of consecutive compatible days. |
| `versions` | Local inventory of unique IDs and their support dates, each with `id`, `from`, and `through`. |
| `requirements` | Every requirement must be met. Each has an `id` and a list of alternative version IDs in `anyOf`; at least one must be supported on a given day. |

Dates are strict UTC calendar dates written as `YYYY-MM-DD`; both ends are included. Use separate requirements for old and new app versions when both need to remain supported. Put versions of an interchangeable SDK in one `anyOf` list.

The JSON result includes all continuous overlaps, a recommended earliest window when one is long enough, and gaps grouped by the requirements that fail. If there is overlap but it is too short, compare the reported durations with `minDays`. For uncovered ranges, use the listed requirements to decide whether to extend existing support, bring a replacement forward, or choose a different window.

Exit status: **0** an eligible window exists; **1** no eligible window (a valid JSON report is still written); **2** invalid input or usage (error on stderr).

This is an offline planning tool. It does not discover compatibility or validate real platform behavior. An alternative can switch during a viable window; if the same version must work for the entire window, give it its own requirement.

MIT license.
