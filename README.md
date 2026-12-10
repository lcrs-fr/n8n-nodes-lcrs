# n8n-nodes-lcrs

n8n community node for [lcrs.fr](https://lcrs.fr), the short link platform hosted in France.
Create, update, delete and find short links, read click stats and get QR codes; trigger workflows
on link and destination events. Short links can carry tags, UTM parameters and custom domains.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) ·
[Trigger](#trigger) · [Self-hosting](#self-hosting) · [Templates](#templates) ·
[Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in
the n8n community nodes documentation and install `n8n-nodes-lcrs`.

Until n8n verifies this package, a self-hosted n8n 3 only installs it with
`N8N_UNVERIFIED_PACKAGES_ENABLED=true` in its environment (unverified packages are off by default
since n8n 3).

## Credentials

1. In lcrs.fr, create an API key in your workspace: **Integrations › n8n › Create a key for n8n**
   (read and write).
2. In n8n, create an **lcrs.fr API** credential and paste the key. n8n tests it on
   `GET /api/v1/api-keys/current`.
3. Name the credential after your lcrs.fr workspace: one key belongs to one workspace.

A read-only key connects and can find links, read stats and QR codes, but creating, updating or
deleting links is refused with the message of the API.

## Operations

**Link → Create** (Create Short Link): `POST /api/v1/links`.

| Field | Notes |
|---|---|
| Destination URL | Required. |
| Slug | Custom end of the short link; random when empty. |
| Domain Name or ID | Active domains of the workspace; the default domain when empty. |
| Title | 100 characters at most. |
| Tags | One `key=value` per line. |
| UTM Source, Medium, Campaign, Term, Content | Added to the destination. |
| Expires At | Without a time zone, the time zone of the workflow applies. |
| Delete on Expiry | Yes by default. |
| Dedupe Key | Map a unique ID from your source (row ID, post ID). Left empty, identical values within 30 days return the same link. |

Empty fields are never sent. Each creation carries an `Idempotency-Key` computed from the dedupe
key, or from the values sent: running the same step again returns the same link instead of a
duplicate (`replayed: true`), with its current state. If that link was deleted in the meantime, the
step fails and asks for a unique dedupe key.

Output: `link_id`, `short_url`, `slug`, `domain`, `destination_url`, `title`, `status`,
`click_count`, `created_at`, `updated_at`, `expires_at`, `tags_text` (`client=dupont; canal=mail`),
`tags` (list of `{key, value}`), `routing_rules_count` (number of routing rules, `0` without rules),
`routing_rules` (the rules as JSON text, `[]` without rules) and `replayed`.

**Return Existing Link if Found** (option of Create): before creating, the node looks for the most
recent link of the workspace already redirecting to the destination URL (compared without `utm_*`
parameters when a UTM field is set) and returns it instead; the output then also has `created`
(`false` for a link found, `true` for a link created).

**Link → Get Many** (Find Link): `GET /api/v1/links`, most recent first. Filters: Short URL (with or
without `https://`), Slug, Destination URL and Ignore UTM Parameters; without filters, every link of
the workspace. Output: one item per link (fields below, without `replayed`) with `matches` (number of
links matching). No link found: no item.

Update, Delete, Get Stats and Get QR Code take a **Link**: its ID (`lnk_…`), its short URL (with or
without `https://`) or its slug. A slug used on several domains of the workspace is refused: give
the short URL or the ID.

**Link → Update**: `PATCH /api/v1/links/{id}`. Update Fields: Destination URL, Title, Tags (added
or replaced, the other tags stay), Remove Tags (keys, one per line or separated by commas), UTM
fields, Expires At, Clear Expiry. Empty fields are never sent. Output: the updated link.

**Link → Delete**: `DELETE /api/v1/links/{id}`. Output: `id`, `deleted`.

**Link → Get Stats**: Period (Last 7 Days, Last 30 Days, Previous Month in Paris time, Custom with
From and To). Output: `total_clicks`, `click_count_all_time`, `by_day` (`{date, clicks}`),
`top_countries`, `top_referrers` (`(direct)` without referrer) and `top_devices` (5 at most), and
`plan_notice`. On the Free plan, which has no statistics API, the step succeeds with
`click_count_all_time` only and `plan_notice` set to the message of the API.

**Link → Get QR Code**: Format (PNG or SVG), Size (PNG only: Automatic, 256, 512, 1024 or 2048 px),
Style (Standard, or Brand: colours and logo of the workspace on paid plans). The image is put in the
binary field **Put Output File in Field** (`data`) as `qr-<slug>.png` or `.svg`. Output: `short_url`
and `style`, the style served (`standard` when the plan has no branded QR codes).

Errors show the message of the lcrs.fr API (in French) and its details. Enable **Retry On Fail**
for rate limits (`429 rate_limited`) and temporary errors; a plan limit (`quota_exceeded`) or the
24-hour creation cap (`creation_limit_reached`) is never worth retrying.

## Trigger

**lcrs.fr Trigger** starts the workflow when an event happens in the workspace of the credential.
Each active trigger creates one webhook in lcrs.fr (`POST /api/v1/webhooks`), which counts toward
the webhook limit of your plan; it is deleted when the workflow is deactivated.

| Event | Fires when |
|---|---|
| New Link | a short link is created |
| Updated Link | a short link is updated |
| Deleted Link | a short link is deleted |
| Expired Link | a short link expires |
| Link Moderated | lcrs.fr blocks a link or puts it under review |
| Link Restored | a moderated link is restored |
| Destination Down | the destination of a monitored link stops responding |
| Destination Back Up | the destination of a monitored link responds again |
| Click Threshold Reached | a link reaches the **Threshold** (1 to 100,000,000 clicks) |

Every delivery is signed (`Lcrs-Signature`, HMAC-SHA256 of the raw body with the secret returned
when the webhook was created); the trigger checks the signature and answers `401` to a forged or
stale delivery. A test delivery sent from lcrs.fr (`webhook.test`) is accepted without starting the
workflow.

**Use Sample Event** (under **Options**): while listening for a test event in the editor, lcrs.fr sends a test delivery
right away and the trigger returns sample events (your latest matching links, or a fictitious one,
marked `sample`) instead of waiting for a real event.

Output: `id` (event ID), `event_type`, `occurred_at`, `workspace_id`, the link fields of
[Operations](#operations) (without `replayed`), plus `threshold` and `threshold_click_count`
(Click Threshold Reached), `moderation_state` and `moderation_reason` (Link Moderated),
`expired_deleted` (Expired Link), `destination_state`, `destination_unstable`,
`destination_reason`, `destination_http_status`, `destination_checked_at` and
`alert_destination_url` (the destination concerned: the default one or that of a routing rule)
(Destination Down and Back Up).

When the plan limit is reached, activation fails with the message of the API and a link to
**Integrations**, where webhooks of automation tools can be removed.

## Self-hosting

Triggers need an instance reachable from the Internet over HTTPS: on a self-hosted instance, set
`N8N_WEBHOOK_URL` (`WEBHOOK_URL` before n8n 3) to its public https address. lcrs.fr refuses
private, local or plain http addresses; actions work without it.

Test listening creates a temporary webhook that counts toward your plan limit; it is deleted when
listening stops.

## Templates

Ready-to-use workflows are in
[`templates/`](https://github.com/lcrs-fr/n8n-nodes-lcrs/tree/main/templates): Google Sheets row →
short link written back to the row, blog post (RSS) → tagged short link → LinkedIn post, and
Destination Down → Slack alert.

## Compatibility

Built with `@n8n/node-cli` and tested with n8n-workflow 3. No runtime dependency.

## Resources

- [lcrs.fr and n8n](https://lcrs.fr/integrations/n8n)
- [lcrs.fr API reference](https://lcrs.fr/docs/api)
- Support: support@lcrs.fr

## License

[MIT](LICENSE.md)
