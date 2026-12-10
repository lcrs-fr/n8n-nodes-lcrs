# n8n workflow templates for lcrs.fr

Ready-to-use workflows for the [n8n-nodes-lcrs](https://www.npmjs.com/package/n8n-nodes-lcrs)
community node. Import a file in n8n (**Workflows › Import from File**), set the credentials, then
activate the workflow. They are submitted one at a time to the n8n template library from the
creator account of lcrs.fr.

| File | Template | Nodes |
|---|---|---|
| [`spreadsheet-to-short-link.json`](spreadsheet-to-short-link.json) | Spreadsheet → short link | Schedule (every minute) → Google Sheets Get Rows → Settings → If (row needs a link) → lcrs.fr Create (existing link returned, error output) → Google Sheets Update Row (link or error) |
| [`article-to-social-post.json`](article-to-social-post.json) | Article → short link → social post | RSS Feed Trigger → lcrs.fr Create (UTM, tag, dedupe key) → LinkedIn Create Post |
| [`destination-down-alert.json`](destination-down-alert.json) | Destination down → team alert | lcrs.fr Trigger (Destination Down) → Slack Send Message |

Each workflow carries a sticky note with its setup steps and no stored credentials.

## Spreadsheet → short link

**Create a short link for each new Google Sheets row with lcrs.fr**

Create a short link for each new Google Sheets row and write it back to the row. Every minute, the
workflow reads the sheet (**Get Rows**, which gives the `row_number` of each row) and handles the
rows that have a URL but no `short_url` and no `status`: it creates the lcrs.fr short link, with the
tags and the UTM campaign of its **Settings** node, and writes it in the `short_url` column of the
same row, with `created` or `existing` in the `status` column.

A URL that already has a link in the workspace gets that link back (**Return Existing Link if
Found**). When lcrs.fr refuses a URL, the error output of the node writes `error (execution <id>)`
in `status` and the other rows go on; clearing the `status` of a row tries it again. The Google
Sheets trigger (**Row Added**) was left aside: in n8n 3.4.4 it gives no row number and skips the
rows present at its first poll.

Set up: a sheet with a header row `url`, `title`, `short_url` and `status`; a Google Sheets
credential (the sheet is picked once, in **Read sheet rows**); an lcrs.fr API credential (lcrs.fr →
your workspace → Integrations › n8n › Create a key for n8n). Tested on 2026-12-10 with a real Google
Sheet on n8n 3.4.4 and n8n-nodes-lcrs 1.0.2: new link, existing link, refused URL and retry, row
already filled. Image of the workflow for the template library:
[`spreadsheet-to-short-link.png`](spreadsheet-to-short-link.png).

## Article → short link → social post

**Share each new blog post on LinkedIn with a tagged lcrs.fr short link**

Share each new blog post on LinkedIn with a tagged short link. When your RSS or Atom feed gets a
new item, the workflow creates an lcrs.fr short link with UTM parameters (`linkedin`, `social`,
`blog`) and a `channel=linkedin` tag, then posts the title and the short link on LinkedIn. The post
ID is the dedupe key, so a post read twice keeps one short link, and the clicks of the post show
up in lcrs.fr by channel and campaign.

Set up: the URL of your feed; an lcrs.fr API credential; a LinkedIn credential and the person or
organization who posts.

## Destination down → team alert

**Warn your team in Slack when an lcrs.fr link destination goes down**

Warn your team in Slack, or by e-mail, when a link destination stops responding. lcrs.fr monitors
the destinations of your links; when one goes down, the lcrs.fr Trigger starts the workflow and
posts the short link, the destination, the reason and the HTTP status in a Slack channel. Replace
the Slack node with Send Email or Gmail to alert by e-mail.

Set up: an lcrs.fr API credential; a Slack credential and channel. Triggers need an n8n instance
reachable from the Internet over HTTPS; the active trigger is one webhook of your lcrs.fr plan,
deleted when you deactivate the workflow.
