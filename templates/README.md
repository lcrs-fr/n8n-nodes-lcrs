# n8n workflow templates for lcrs.fr

Ready-to-use workflows for the [n8n-nodes-lcrs](https://www.npmjs.com/package/n8n-nodes-lcrs)
community node. Import a file in n8n (**Workflows › Import from File**), set the credentials, then
activate the workflow. They are submitted one at a time to the n8n template library from the
creator account of lcrs.fr.

| File | Template | Nodes |
|---|---|---|
| [`spreadsheet-to-short-link.json`](spreadsheet-to-short-link.json) | Spreadsheet → short link | Schedule (every minute) → Google Sheets Get Rows → Settings → If (row needs a link) → lcrs.fr Create (existing link returned, error output) → Google Sheets Update Row (link or error) |
| [`article-to-social-post.json`](article-to-social-post.json) | Article → short link → social post | RSS Feed Trigger → lcrs.fr Create (UTM, tag, dedupe key) → LinkedIn Create Post |
| [`fix-broken-link-wayback.json`](fix-broken-link-wayback.json) | Broken link → moved page or Wayback Machine copy, after approval | lcrs.fr Trigger (Destination Down) → Settings → If (main destination) → HTTP Request (Wayback Machine CDX, archived page) → HTML (title) → HTTP Request (sitemap, sub-sitemaps) → Code (candidate pages) → Basic LLM Chain (Anthropic Chat Model, Structured Output Parser) → If (match accepted) → HTTP Request (new page answers) → Code (proposal) → Send Email and wait for approval → lcrs.fr Get Many (link read again) → If (still broken) → lcrs.fr Update (destination, tag) → Send Email; manual fix e-mail otherwise |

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

## Broken link → moved page or Wayback Machine copy, after approval

**Fix broken lcrs.fr short links with Claude: find the moved page or a Wayback Machine copy**

When lcrs.fr confirms that the destination of a short link is down, the workflow looks for the
page's new address on the same site. It takes the latest capture of the old address that answered
HTTP 200 on the Wayback Machine (CDX API, UTM parameters left out) and reads its title, heading and
description. It then reads the site's `sitemap.xml`, and up to 10 sitemaps when that file is a
sitemap index, ranks the pages of the same host by the words they share with the old address and
title, and sends the first 100 to Claude (Anthropic Chat Model, Claude Opus 5.5, adaptive thinking
at low effort, JSON answer checked by a Structured Output Parser). Claude returns one address, a
confidence from 0 to 100 and a sentence of explanation. The address is kept only if it is in the
list, reaches the minimum confidence (70) and answers HTTP 200.

The e-mail carries one proposal: the moved page, else the archived copy. It has two buttons, *Use
this address* and *Leave unchanged* (Send Email, *Send and Wait for Response*, 3 days by default; no
answer means no change). On approval the workflow reads the link again and changes its destination
only if it is still the broken one, then adds the tag `repaired=moved` or `repaired=wayback` and
confirms by e-mail. No proposal, or a broken address that belongs to a routing rule: an e-mail asks
for a manual fix, with the address of the link's page in lcrs.fr.

Set up: an lcrs.fr API credential (trigger, Get Many, Update), an Anthropic credential (Claude), an
SMTP credential (three e-mail nodes), recipient and sender in **Settings**. Triggers need an n8n
instance reachable from the Internet over HTTPS; the active trigger is one webhook of your lcrs.fr
plan. n8n's Anthropic Chat Model sends `thinking: disabled` unless told otherwise, which Claude Opus
5.5 refuses: keep the node's thinking mode on *Adaptive*.

Tested on 2026-12-12 on n8n 3.4.4 with n8n-nodes-lcrs 1.0.2 against the development application
(real `destination.down` events, Mailpit for the e-mails), first without Claude: approved fix
(link updated and tagged, redirect to the copy), declined, link changed before the approval,
routing rule destination, no capture (12 links). Then with Claude, on a local site with a sitemap
index of 22 pages: a blog post moved under `/guides/` without a redirect was found among close
decoys (confidence 80, link updated, tag `repaired=moved`); a page with no equivalent got no
match and the manual fix e-mail; a Wikipedia article (no readable sitemap) got the archived copy
(tag `repaired=wayback`). One Claude request used about 1,350 input and 100 output tokens, under
one cent. Not played: the end of the waiting time without an answer. The Wayback Machine answers
`429` and then refuses connections when dozens of destinations break at once: those links get no
archived copy. n8n ignores approval clicks from clients it takes for bots (curl, link scanners).
