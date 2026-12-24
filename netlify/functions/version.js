exports.handler = async function () {
  // Netlify supplies a unique deploy id; COMMIT_REF is a safe fallback.
  const version = process.env.DEPLOY_ID || process.env.COMMIT_REF || "local";
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
      "Access-Control-Allow-Origin": "*"
    },
    body: JSON.stringify({ success: true, version: version })
  };
};
