# Changelog

## 1.0.2

- lcrs.fr Trigger: Use Sample Event moves into the new Options collection. Workflows that used
  it must set it again under Options.

## 1.0.1

- lcrs.fr Trigger: the Threshold field now says "workflow" instead of "scenario".

## 1.0.0

- Link → Create (Create Short Link): tags, UTM parameters, domain, expiry, dedupe key, and
  Return Existing Link if Found.
- Link → Get Many (Find Link), Update, Delete, Get Stats (clicks by day, top countries, referrers
  and devices) and Get QR Code (PNG or SVG file).
- lcrs.fr API credential (API key), tested on `GET /api/v1/api-keys/current`.
- lcrs.fr Trigger: nine events (links created, updated, deleted, expired, moderated, restored,
  destinations down and back up, click thresholds), signed deliveries checked, Use Sample Event.
