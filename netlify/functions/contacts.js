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

function svConfig() {
  return {
    claimedTag: process.env.SECOND_VISIT_CLAIMED_TAG || 'second-visit-claimed',
    redeemedTag: process.env.SECOND_VISIT_REDEEMED_TAG || 'second-visit-redeemed',
    offerFieldId: process.env.SECOND_VISIT_OFFER_FIELD_ID || 'y5bNge6bNvXGiAYrPAJh',
    statusFieldId: process.env.SECOND_VISIT_STATUS_FIELD_ID || 'bQFFJeav1u3zTAreN0Ca',
    claimDateFieldId: process.env.SECOND_VISIT_CLAIM_DATE_FIELD_ID || '545eJalENI85C0R0sX8K',
    expirationFieldId: process.env.SECOND_VISIT_EXPIRATION_FIELD_ID || 'VNMM5dfXvOE2bZUgPRtD',
    redemptionDateFieldId: process.env.SECOND_VISIT_REDEMPTION_DATE_FIELD_ID || 'fcIsB3zP5uiyNNG5t9zq',
    windowDays: parseInt(process.env.SECOND_VISIT_WINDOW_DAYS || '14', 10)
  };
}

function getCustomFieldValue(customFields, fieldId) {
  if (!customFields || !fieldId) return null;
  const f = customFields.find(x => x.id === fieldId);
  return f ? (f.value != null ? f.value : null) : null;
}

function deriveSecondVisitStatus(claimDate, expirationDate, redemptionDate, statusFieldValue, sv) {
  const now = new Date();
  const statusLower = statusFieldValue ? String(statusFieldValue).toLowerCase() : null;

  // Redeemed: status field = "Redeemed" OR redemption date populated
  if (redemptionDate || statusLower === 'redeemed') return 'Redeemed';

  // Compute expiration (use field or fall back to claimDate + window)
  let exp = expirationDate ? new Date(expirationDate) : null;
  if (!exp && claimDate) {
    exp = new Date(claimDate);
    exp.setDate(exp.getDate() + sv.windowDays);
  }

  // Expired: current date past expiration AND status not Redeemed
  if (exp && now > exp) return 'Expired';

  // Explicit status field overrides if it says Expired
  if (statusLower === 'expired') return 'Expired';

  // Active: status field absent or explicitly "Active", within window, not redeemed
  return 'Active';
}

async function fetchAllContacts(locationId) {
  let all = [];
  let page = 1;
  const maxPages = 10;
  while (page <= maxPages) {
    const offset = (page - 1) * 100;
    const res = await ghlRequest(`/contacts/?locationId=${locationId}&limit=100&startAfter=${offset}`, 'GET');
    if (res.status !== 200) {
      const err = new Error(`GHL API error: ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const contacts = res.body.contacts || [];
    all = all.concat(contacts);
    if (contacts.length < 100) break;
    page++;
  }
  return all;
}

exports.handler = async function(event, context) {
  const apiKey = process.env.GHL_API_KEY;
  const locationId = process.env.GHL_LOCATION_ID;
  const qs = event.queryStringParameters || {};
  const campaign = qs.campaign === 'second-visit' ? 'second-visit' : 'ftv';
  const mode = qs.mode || (campaign === 'second-visit' ? 'active' : 'eligible');

  if (!apiKey || !locationId) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing required environment variables (GHL_API_KEY, GHL_LOCATION_ID)' })
    };
  }

  try {
    const allContacts = await fetchAllContacts(locationId);

    if (campaign === 'second-visit') {
      const sv = svConfig();
      const claimedLower = sv.claimedTag.toLowerCase();

      const enriched = allContacts
        .filter(c => (c.tags || []).some(t => t.toLowerCase() === claimedLower))
        .map(c => {
          const cf = c.customFields || [];
          const offer = getCustomFieldValue(cf, sv.offerFieldId);
          const statusField = getCustomFieldValue(cf, sv.statusFieldId);
          const claimDate = getCustomFieldValue(cf, sv.claimDateFieldId);
          const expirationDate = getCustomFieldValue(cf, sv.expirationFieldId);
          const redemptionDate = getCustomFieldValue(cf, sv.redemptionDateFieldId);
          const status = deriveSecondVisitStatus(claimDate, expirationDate, redemptionDate, statusField, sv);

          let computedExpiration = expirationDate;
          if (!computedExpiration && claimDate) {
            const d = new Date(claimDate);
            d.setDate(d.getDate() + sv.windowDays);
            computedExpiration = d.toISOString();
          }

          const name = c.contactName || c.name || [c.firstName, c.lastName].filter(Boolean).join(' ') || null;
          return {
            id: c.id,
            name,
            phone: c.phone || null,
            email: c.email || null,
            dateAdded: c.dateAdded || null,
            dateUpdated: c.dateUpdated || null,
            tags: c.tags || [],
            offer: offer || null,
            claimDate: claimDate || null,
            expirationDate: computedExpiration || null,
            redemptionDate: redemptionDate || null,
            status
          };
        });

      const wanted = mode.toLowerCase();
      const filtered = enriched.filter(c => c.status.toLowerCase() === wanted);

      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: filtered, campaign })
      };
    }

    // FTV (existing logic)
    const redemptionTag = process.env.REDEMPTION_TAG;
    const redeemedTag = process.env.REDEEMED_TAG;
    const primaryFieldId = process.env.PRIMARY_ACTION_FIELD_ID;

    if (!redemptionTag || !redeemedTag) {
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Missing FTV environment variables (REDEMPTION_TAG, REDEEMED_TAG)' })
      };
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
      body: JSON.stringify({ contacts: mapped, campaign })
    };
  } catch (err) {
    return {
      statusCode: err.status || 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message })
    };
  }
};
