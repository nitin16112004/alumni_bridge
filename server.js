require('dotenv').config({ path: require('path').join(__dirname, '.env') });
const http = require('http');
const { Server } = require('socket.io');
const app = require('./src/app');
const connectDB = require('./config/db');
const initSocket = require('./socket/index');
const { createCorsOptions } = require('./config/cors');

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);
const socketCorsOptions = createCorsOptions();
const io = new Server(server, {
  cors: {
    ...socketCorsOptions,
    methods: ['GET', 'POST'],
  },
});

app.set('io', io);
initSocket(io);

connectDB().then(() => {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
});
