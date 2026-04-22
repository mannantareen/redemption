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

## Required Environment Variables

| Variable | Description |
|----------|-------------|
| `GHL_API_KEY` | GoHighLevel Private Integration API key (starts with `pit-`) |
| `GHL_LOCATION_ID` | GHL sub-account location ID |
| `REDEMPTION_TAG` | Tag marking a contact as eligible (e.g., `ftv_qualified`) |
| `REDEEMED_TAG` | Tag marking a contact as redeemed (e.g., `ftv_rewarded`) |
| `PRIMARY_ACTION_FIELD_ID` | GHL custom field ID for storing check-in timestamp |

## Optional Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `REDEMPTION_TITLE` | `Redemption Dashboard` | Dashboard title shown in UI |
| `REDEMPTION_WINDOW_DAYS` | `14` | Days after contact.dateAdded that they can redeem |

## Running

The app runs via the "Start application" workflow with `node server.js`.
Server listens on `0.0.0.0:5000`.

## GHL API

- Base URL: `https://services.leadconnectorhq.com`
- Auth: `Authorization: Bearer <GHL_API_KEY>`
- Version header: `2021-07-28`
- Endpoints used: `GET /contacts/`, `GET /contacts/:id`, `PUT /contacts/:id`
