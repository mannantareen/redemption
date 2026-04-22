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

function svConfig() {
  return {
    claimedTag: process.env.SECOND_VISIT_CLAIMED_TAG || 'second-visit-claimed',
    redeemedTag: process.env.SECOND_VISIT_REDEEMED_TAG || 'second-visit-redeemed',
    statusFieldId: process.env.SECOND_VISIT_STATUS_FIELD_ID || 'bQFFJeav1u3zTAreN0Ca',
    redemptionDateFieldId: process.env.SECOND_VISIT_REDEMPTION_DATE_FIELD_ID || 'fcIsB3zP5uiyNNG5t9zq',
    expirationFieldId: process.env.SECOND_VISIT_EXPIRATION_FIELD_ID || 'VNMM5dfXvOE2bZUgPRtD'
  };
}

function fieldVal(customFields, id) {
  if (!customFields || !id) return null;
  const f = customFields.find(x => x.id === id);
  return f ? (f.value != null ? f.value : null) : null;
}

async function handleSecondVisit(contactId) {
  const sv = svConfig();
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Missing GHL_API_KEY' }) };
  }

  const getRes = await ghlRequest(`/contacts/${contactId}`, 'GET');
  if (getRes.status !== 200) {
    return { statusCode: getRes.status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: `Failed to fetch contact: ${getRes.status}` }) };
  }

  const contact = getRes.body.contact || getRes.body;
  const tags = (contact.tags || []).map(t => t.toLowerCase());
  const cf = contact.customFields || [];
  const status = fieldVal(cf, sv.statusFieldId);
  const redemptionDate = fieldVal(cf, sv.redemptionDateFieldId);
  const expirationDate = fieldVal(cf, sv.expirationFieldId);

  if (!tags.includes(sv.claimedTag.toLowerCase())) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Contact has no active second-visit claim' })
    };
  }

  if (redemptionDate || (status && String(status).toLowerCase() === 'redeemed') || tags.includes(sv.redeemedTag.toLowerCase())) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Already redeemed' })
    };
  }

  if (expirationDate && new Date() > new Date(expirationDate)) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ success: false, message: 'Offer expired' })
    };
  }

  const timestamp = new Date().toISOString();
  const newTags = Array.from(new Set([...tags, sv.redeemedTag.toLowerCase()]));

  const putRes = await ghlRequest(`/contacts/${contactId}`, 'PUT', {
    tags: newTags,
    customFields: [
      { id: sv.statusFieldId, value: 'Redeemed' },
      { id: sv.redemptionDateFieldId, value: timestamp }
    ]
  });

  if (putRes.status !== 200 && putRes.status !== 201) {
    return { statusCode: putRes.status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: `Failed to update contact: ${putRes.status}` }) };
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ success: true, redemptionDate: timestamp })
  };
}

async function handleFtv(contactId) {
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

  const getRes = await ghlRequest(`/contacts/${contactId}`, 'GET');
  if (getRes.status !== 200) {
    return { statusCode: getRes.status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: `Failed to fetch contact: ${getRes.status}` }) };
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

  const newTags = tags.filter(t => t !== redemptionTag.toLowerCase()).concat(redeemedTag.toLowerCase());
  const timestamp = new Date().toISOString();

  const putRes = await ghlRequest(`/contacts/${contactId}`, 'PUT', {
    tags: newTags,
    customFields: [{ id: primaryFieldId, value: timestamp }]
  });

  if (putRes.status !== 200 && putRes.status !== 201) {
    return { statusCode: putRes.status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: `Failed to update contact: ${putRes.status}` }) };
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ success: true, checkedInAt: timestamp })
  };
}

exports.handler = async function(event, context) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  let payload;
  try { payload = JSON.parse(event.body || '{}'); }
  catch (e) {
    return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Invalid JSON body' }) };
  }

  const contactId = payload.contactId;
  const qs = event.queryStringParameters || {};
  const campaign = (payload.campaign || qs.campaign) === 'second-visit' ? 'second-visit' : 'ftv';

  if (!contactId) {
    return { statusCode: 400, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'contactId is required' }) };
  }

  try {
    if (campaign === 'second-visit') return await handleSecondVisit(contactId);
    return await handleFtv(contactId);
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
