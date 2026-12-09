# n8n workflow templates for lcrs.fr

Ready-to-use workflows for the [n8n-nodes-lcrs](https://www.npmjs.com/package/n8n-nodes-lcrs)
community node. Import a file in n8n (**Workflows › Import from File**), set the credentials, then
activate the workflow. They are submitted one at a time to the n8n template library from the
creator account of lcrs.fr.

| File | Template | Nodes |
|---|---|---|
| [`spreadsheet-to-short-link.json`](spreadsheet-to-short-link.json) | Spreadsheet → short link | Google Sheets Trigger (row added) → lcrs.fr Create → Google Sheets Update Row |
| [`article-to-social-post.json`](article-to-social-post.json) | Article → short link → social post | RSS Feed Trigger → lcrs.fr Create (UTM, tag, dedupe key) → LinkedIn Create Post |
| [`destination-down-alert.json`](destination-down-alert.json) | Destination down → team alert | lcrs.fr Trigger (Destination Down) → Slack Send Message |

Each workflow carries a sticky note with its setup steps and no stored credentials.

## Spreadsheet → short link

**Create a short link for each new Google Sheets row with lcrs.fr**

Create a short link for each new Google Sheets row and write it back to the row. Add a row with a
URL (and an optional title) to your sheet: the workflow creates the lcrs.fr short link, with a
`source=google-sheets` tag, and writes it in the `short_url` column of the same row. Running a row
again returns the same short link instead of a duplicate.

Set up: a sheet with a header row `url`, `title` and `short_url`; a Google Sheets credential; an
lcrs.fr API credential (lcrs.fr → your workspace → Integrations › n8n › Create a key for n8n).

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
