exports.handler = async function(event, context) {
  const title = process.env.REDEMPTION_TITLE || 'Redemption Dashboard';
  const windowDays = parseInt(process.env.REDEMPTION_WINDOW_DAYS || '14', 10);
  const secondVisitTitle = process.env.SECOND_VISIT_TITLE || 'Second Visit Redemption';
  const secondVisitWindowDays = parseInt(process.env.SECOND_VISIT_WINDOW_DAYS || '14', 10);

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title,
      redemptionWindowDays: windowDays,
      campaigns: {
        ftv: {
          title,
          windowDays
        },
        'second-visit': {
          title: secondVisitTitle,
          windowDays: secondVisitWindowDays
        }
      }
    })
  };
};
