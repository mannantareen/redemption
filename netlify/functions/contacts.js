const https = require('https');

function ghlRequest(path, method, body) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'services.leadconnectorhq.com',
      path,
      method: method || 'GET',
      headers: {
        'Authorization': `Bearer ${process.env.GHL_API_KEY}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch (e) { resolve({ status: res.statusCode, body: data }); }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

exports.handler = async function(event, context) {
  const apiKey = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;
  const redemptionTag = process.env.REDEMPTION_TAG;
  const redeemedTag = process.env.REDEEMED_TAG;
  const primaryFieldId = process.env.PRIMARY_ACTION_FIELD_ID;
  const mode = (event.queryStringParameters && event.queryStringParameters.mode) || 'eligible';

  if (!apiKey || !locationId || !redemptionTag || !redeemedTag) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing required environment variables (GHL_API_KEY, GHL_LOCATION_ID, REDEMPTION_TAG, REDEEMED_TAG)' })
    };
  }

  try {
    let allContacts = [];
    let page = 1;
    const maxPages = 10;

    while (page <= maxPages) {
      const offset = (page - 1) * 100;
      const res = await ghlRequest(`/contacts/?locationId=${locationId}&limit=100&startAfter=${offset}`, 'GET');

      if (res.status !== 200) {
        return {
          statusCode: res.status,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: `GHL API error: ${res.status}` })
        };
      }

      const contacts = (res.body.contacts || []);
      allContacts = allContacts.concat(contacts);

      if (contacts.length < 100) break;
      page++;
    }

    let filtered;
    if (mode === 'redeemed') {
      filtered = allContacts.filter(c => {
        const tags = (c.tags || []).map(t => t.toLowerCase());
        return tags.includes(redeemedTag.toLowerCase());
      });
    } else {
      filtered = allContacts.filter(c => {
        const tags = (c.tags || []).map(t => t.toLowerCase());
        return tags.includes(redemptionTag.toLowerCase()) && !tags.includes(redeemedTag.toLowerCase());
      });
    }

    const mapped = filtered.map(c => {
      const name = c.contactName || c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || null;
      let checkedInAt = null;
      if (primaryFieldId && c.customFields) {
        const field = c.customFields.find(f => f.id === primaryFieldId);
        if (field && field.value) checkedInAt = field.value;
      }
      return {
        id: c.id,
        name,
        phone: c.phone || null,
        email: c.email || null,
        dateAdded: c.dateAdded || null,
        dateUpdated: c.dateUpdated || null,
        tags: c.tags || [],
        checkedInAt
      };
    });

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacts: mapped })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
