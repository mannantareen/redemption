# Studio M Redemption Engine

A live dashboard for GoHighLevel (GHL) sub-accounts, allowing staff to track and manage contact eligibility for redemptions (FTV offers) and record check-ins.

## Architecture

- **Frontend**: Vanilla HTML/CSS/JS (`index.html`) — single page dashboard
- **Backend**: Node.js Express server (`server.js`) running on port 5000
- **Serverless Functions**: Replicated Netlify functions in `netlify/functions/` (config, contacts, checkin)

The Express server serves `index.html` as a static file and proxies requests to `/.netlify/functions/*` to the local function implementations.

## Project Structure

```
.
├── index.html                    # Frontend dashboard (vanilla JS)
├── server.js                     # Express server (serves static + proxies functions)
├── package.json                  # Node.js dependencies (express)
├── netlify/
│   └── functions/
│       ├── config.js             # Returns REDEMPTION_TITLE and REDEMPTION_WINDOW_DAYS
│       ├── contacts.js           # Fetches eligible/redeemed contacts from GHL API
│       └── checkin.js            # Records check-in (updates GHL contact tags + field)
├── netlify.toml                  # Original Netlify config (not used in Replit)
├── list-custom-fields.js         # CLI utility to look up GHL custom field IDs
├── test-connection.js            # CLI utility to verify GHL API credentials
└── prepare-deploy.sh             # Script for Netlify drag-and-drop deploy
```

## Campaigns

The dashboard now supports **two campaigns** selectable from the dropdown:

1. **FTV Redemption** — original tag-based eligibility / check-in flow.
2. **Second Visit Redemption** — claim-based flow where contacts click trigger
   links in an email to claim a 14-day return-visit offer. Staff verify and
   mark the offer as redeemed from the dashboard. The dashboard shows
   Active / Redeemed / Expired views.

The frontend passes `?campaign=ftv|second-visit` to the contacts and checkin
functions; backend logic and field mapping switch accordingly.

## Required Environment Variables (FTV)

| Variable | Description |
|----------|-------------|
| `GHL_API_KEY` | GoHighLevel Private Integration API key (starts with `pit-`) |
| `GHL_LOCATION_ID` | GHL sub-account location ID |
| `REDEMPTION_TAG` | Tag marking a contact as eligible (e.g., `ftv_qualified`) |
| `REDEEMED_TAG` | Tag marking a contact as redeemed (e.g., `ftv_rewarded`) |
| `PRIMARY_ACTION_FIELD_ID` | GHL custom field ID for storing check-in timestamp |

## Optional Environment Variables (FTV)

| Variable | Default | Description |
|----------|---------|-------------|
| `REDEMPTION_TITLE` | `Redemption Dashboard` | Dashboard title shown in UI |
| `REDEMPTION_WINDOW_DAYS` | `14` | Days after contact.dateAdded that they can redeem |

## Second Visit Environment Variables (all optional — sensible defaults)

| Variable | Default | Description |
|----------|---------|-------------|
| `SECOND_VISIT_TITLE` | `Second Visit Redemption` | Title shown when this campaign is selected |
| `SECOND_VISIT_WINDOW_DAYS` | `14` | Days from claim to expiration |
| `SECOND_VISIT_CLAIMED_TAG` | `second-visit-claimed` | Tag added when a contact clicks a claim trigger link |
| `SECOND_VISIT_REDEEMED_TAG` | `second-visit-redeemed` | Tag added when staff marks the offer redeemed |
| `SECOND_VISIT_OFFER_FIELD_ID` | `y5bNge6bNvXGiAYrPAJh` | GHL custom field — the chosen offer (Burger / Pitcher / etc.) |
| `SECOND_VISIT_STATUS_FIELD_ID` | `bQFFJeav1u3zTAreN0Ca` | GHL custom field — Active / Redeemed / Expired |
| `SECOND_VISIT_CLAIM_DATE_FIELD_ID` | `545eJalENI85C0R0sX8K` | GHL custom field — date/time of trigger click |
| `SECOND_VISIT_EXPIRATION_FIELD_ID` | `VNMM5dfXvOE2bZUgPRtD` | GHL custom field — claim date + window |
| `SECOND_VISIT_REDEMPTION_DATE_FIELD_ID` | `fcIsB3zP5uiyNNG5t9zq` | GHL custom field — populated when staff marks redeemed |

### Second Visit Status Logic (computed in `contacts.js`)

- **Active**: `second-visit-claimed` tag present, status field is not "Redeemed",
  current date is before expiration, and redemption-date field is empty.
- **Redeemed**: status field equals "Redeemed" or redemption-date field is populated.
- **Expired**: current date is past expiration and status is not "Redeemed".

If the expiration field is empty but a claim date exists, expiration is computed
as `claimDate + SECOND_VISIT_WINDOW_DAYS`.

### Staff redemption action (Second Visit)

`POST /.netlify/functions/checkin?campaign=second-visit` with `{ contactId }`:

1. Sets the status field to `Redeemed`.
2. Sets the redemption-date field to the current ISO timestamp.
3. Adds the `second-visit-redeemed` tag.
4. Refuses if the contact is already redeemed or past expiration.

## Running

The app runs via the "Start application" workflow with `node server.js`.
Server listens on `0.0.0.0:5000`.

## GHL API

- Base URL: `https://services.leadconnectorhq.com`
- Auth: `Authorization: Bearer <GHL_API_KEY>`
- Version header: `2021-07-28`
- Endpoints used: `GET /contacts/`, `GET /contacts/:id`, `PUT /contacts/:id`
