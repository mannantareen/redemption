exports.handler = async function(event, context) {
  const title = process.env.REDEMPTION_TITLE || 'Redemption Dashboard';
  const windowDays = parseInt(process.env.REDEMPTION_WINDOW_DAYS || '14', 10);

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      redemptionWindowDays: windowDays
    })
  };
};
