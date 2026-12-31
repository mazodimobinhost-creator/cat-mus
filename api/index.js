// Vercel serverless entry point: every /api/* request is rewritten to this function (see vercel.json),
// which runs the same Express app as the local server (server/index.js).
import app from '../server/index.js';

export default app;
