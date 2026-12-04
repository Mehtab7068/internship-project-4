import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';

async function start() {
  try {
    await connectDB();
  } catch (error) {
    if (env.MONGODB_URI !== 'mongodb://127.0.0.1:27017/homora') throw error;
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const memory = await MongoMemoryServer.create();
    await connectDB(memory.getUri());
    console.log('[HOMORA] Using an ephemeral MongoDB memory server for local development.');
  }
  const app = createApp();
  const server = app.listen(env.PORT, () => console.log(`HOMORA API listening on http://localhost:${env.PORT}`));
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((error) => {
  console.error('Failed to start HOMORA:', error.message);
  process.exit(1);
});
