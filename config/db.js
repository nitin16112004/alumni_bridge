const mongoose = require('mongoose');

const connectDB = async () => {
  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS) || 10000,
    autoIndex: process.env.MONGOOSE_AUTO_INDEX === 'true'
      || process.env.NODE_ENV !== 'production',
  });
  console.log('MongoDB connected');
  return mongoose.connection;
};

module.exports = connectDB;
