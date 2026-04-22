const https = require('https');

function ghlRequest(path, method, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = body ? JSON.stringify(body) : null;
    const options = {
      hostname: 'services.leadconnectorhq.com',
      path,
      method: method || 'GET',
      headers: {
        'Authorization': `Bearer ${process.env.GHL_API_KEY}`,
        'Version': '2021-07-28',
        'Content-Type': 'application/json',
        ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {})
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
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

exports.handler = async function(event, context) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.GHL_API_KEY;
  const redemptionTag = process.env.REDEMPTION_TAG;
  const redeemedTag = process.env.REDEEMED_TAG;
  const primaryFieldId = process.env.PRIMARY_ACTION_FIELD_ID;

  if (!apiKey || !redemptionTag || !redeemedTag || !primaryFieldId) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing required environment variables' })
    };
  }

  let contactId;
  try {
    const payload = JSON.parse(event.body || '{}');
    contactId = payload.contactId;
  } catch (e) {
    return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Invalid JSON body' }) };
  }

  if (!contactId) {
    return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'contactId is required' }) };
  }

  try {
    const getRes = await ghlRequest(`/contacts/${contactId}`, 'GET');

    if (getRes.status !== 200) {
      return {
        statusCode: getRes.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Failed to fetch contact: ${getRes.status}` })
      };
    }

    const contact = getRes.body.contact || getRes.body;
    const tags = (contact.tags || []).map(t => t.toLowerCase());
    const customFields = contact.customFields || [];
    const field = customFields.find(f => f.id === primaryFieldId);

    if ((field && field.value) || tags.includes(redeemedTag.toLowerCase())) {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ success: false, message: 'Already checked in' })
      };
    }

    const newTags = tags
      .filter(t => t !== redemptionTag.toLowerCase())
      .concat(redeemedTag.toLowerCase());

    const timestamp = new Date().toISOString();

    const putRes = await ghlRequest(`/contacts/${contactId}`, 'PUT', {
      tags: newTags,
      customFields: [{ id: primaryFieldId, value: timestamp }]
    });

    if (putRes.status !== 200 && putRes.status !== 201) {
      return {
        statusCode: putRes.status,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Failed to update contact: ${putRes.status}` })
      };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: true, checkedInAt: timestamp })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
