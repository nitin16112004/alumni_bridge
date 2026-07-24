require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const http = require('http');
const { Server } = require('socket.io');
const app = require('./src/app');
const connectDB = require('./config/db');
const initSocket = require('./socket/index');
const mongoose = require('mongoose');
const { socketCorsOptions } = require('./config/cors');
const { validateEnv } = require('./config/env');

let server;
let io;
let shuttingDown = false;

const closeHttpServer = () => new Promise((resolve) => {
  if (!server?.listening) return resolve();
  server.close(() => resolve());
});

const closeSocketServer = () => new Promise((resolve) => {
  if (!io) return resolve();
  io.close(() => resolve());
});

const shutdown = async (signal, error, exitCode = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`${signal} received; shutting down`);
  if (error) console.error('Fatal server error', { name: error.name, code: error.code });

  const cleanup = Promise.allSettled([
    closeSocketServer(),
    closeHttpServer(),
    mongoose.connection.readyState ? mongoose.disconnect() : Promise.resolve(),
  ]);
  const timeout = new Promise((resolve) => {
    const timer = setTimeout(resolve, 10000);
    timer.unref();
  });

  await Promise.race([cleanup, timeout]);
  process.exit(exitCode);
};

const installProcessHandlers = () => {
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('unhandledRejection', (error) => shutdown('unhandledRejection', error, 1));
  process.once('uncaughtException', (error) => shutdown('uncaughtException', error, 1));
};

const startServer = async () => {
  const { port } = validateEnv();
  await connectDB();

  server = http.createServer(app);
  io = new Server(server, { cors: socketCorsOptions });
  app.set('io', io);
  initSocket(io);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve();
    });
  });
  console.log(`Server running on port ${port}`);
  return { server, io };
};

if (require.main === module) {
  installProcessHandlers();
  startServer().catch((error) => {
    const isConfigurationError = /environment|NODE_ENV|PORT|must be an integer/i.test(error.message);
    console.error('Server startup failed', {
      name: error.name,
      code: error.code,
      ...(isConfigurationError ? { message: error.message } : {}),
    });
    shutdown('startupFailure', error, 1);
  });
}

module.exports = { installProcessHandlers, shutdown, startServer };
