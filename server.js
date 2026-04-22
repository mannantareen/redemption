const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());

app.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

async function callFunction(funcName, event) {
  const func = require(`./netlify/functions/${funcName}`);
  return func.handler(event, {});
}

function buildEvent(req) {
  return {
    httpMethod: req.method,
    path: req.path,
    queryStringParameters: req.query || {},
    headers: req.headers,
    body: req.body ? JSON.stringify(req.body) : null
  };
}

app.all('/.netlify/functions/:name', async (req, res) => {
  const funcName = req.params.name;
  const allowed = ['config', 'contacts', 'checkin'];

  if (!allowed.includes(funcName)) {
    return res.status(404).json({ error: 'Function not found' });
  }

  try {
    const event = buildEvent(req);
    const result = await callFunction(funcName, event);
    const headers = result.headers || {};
    Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v));
    res.status(result.statusCode || 200).send(result.body);
  } catch (err) {
    console.error(`Error in function ${funcName}:`, err);
    res.status(500).json({ error: err.message });
  }
});

app.use(express.static(path.join(__dirname)));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
