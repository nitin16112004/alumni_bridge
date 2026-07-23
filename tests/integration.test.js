process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-long-enough-for-integration-tests';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_SALT_ROUNDS = '8';
process.env.CLIENT_URL = 'https://frontend.example.com/';
process.env.CLIENT_URLS = 'https://frontend.example.com/,https://secondary.example.com';
process.env.RATE_LIMIT_WINDOW_MS = '900000';
process.env.RATE_LIMIT_MAX_REQUEST = '10000';

jest.mock('../utils/email', () => ({
  sendEmail: jest.fn().mockResolvedValue(undefined),
  otpEmailHtml: jest.fn(otp => `OTP:${otp}`),
}));

const http = require('http');
const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Server } = require('socket.io');
const { io: createSocketClient } = require('socket.io-client');

const app = require('../src/app');
const initSocket = require('../socket');
const { socketCorsOptions } = require('../config/cors');
const College = require('../models/College');
const Conversation = require('../models/Conversation');
const Event = require('../models/Event');
const Job = require('../models/Job');
const Mentor = require('../models/Mentor');
const Otp = require('../models/Otp');
const User = require('../models/User');
const emailUtils = require('../utils/email');

const PASSWORD = 'Password123!';
let mongoServer;

const registerCollege = async (overrides = {}) => {
  const response = await request(app).post('/api/auth/register-college').send({
    name: 'Test College',
    email: 'college@example.com',
    password: PASSWORD,
    domain: 'example.edu',
    ...overrides,
  });
  return response;
};

const registerUser = async (collegeId, overrides = {}) => {
  const response = await request(app).post('/api/auth/register').send({
    name: 'Test User',
    email: 'user@example.com',
    password: PASSWORD,
    role: 'student',
    collegeId,
    ...overrides,
  });
  return response;
};

const approveUser = async (userId) => User.findByIdAndUpdate(
  userId,
  { $set: { isApproved: true, approvalStatus: 'approved' } },
  { new: true }
);

const createApprovedUser = async (collegeId, overrides = {}) => {
  const response = await registerUser(collegeId, overrides);
  expect(response.status).toBe(201);
  await approveUser(response.body.user._id);
  return response;
};

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

const createAcceptedChat = async () => {
  const collegeResponse = await registerCollege();
  const collegeId = collegeResponse.body.college._id;
  const alumni = await createApprovedUser(collegeId, {
    name: 'Alumni User',
    email: 'alumni@example.com',
    role: 'alumni',
    graduationYear: 2020,
  });
  const student = await createApprovedUser(collegeId, {
    name: 'Student User',
    email: 'student@example.com',
    role: 'student',
  });

  const mentorResponse = await request(app)
    .post('/api/mentors')
    .set(bearer(alumni.body.token))
    .send({
      expertise: ['Node.js'],
      company: 'Example Co',
      role: 'Engineer',
      yearsOfExperience: 4,
      bio: 'Backend mentor',
      availability: true,
    });
  expect(mentorResponse.status).toBe(201);

  const mentorshipResponse = await request(app)
    .post('/api/mentorship/request')
    .set(bearer(student.body.token))
    .send({ mentorId: mentorResponse.body._id, message: 'Please mentor me' });
  expect(mentorshipResponse.status).toBe(201);

  const accepted = await request(app)
    .put(`/api/mentorship/respond/${mentorshipResponse.body._id}`)
    .set(bearer(alumni.body.token))
    .send({ status: 'accepted' });
  expect(accepted.status).toBe(200);

  const conversationResponse = await request(app)
    .post('/api/chat/conversations')
    .set(bearer(student.body.token))
    .send({ participantId: alumni.body.user._id });
  expect(conversationResponse.status).toBe(201);

  return {
    collegeId,
    alumni,
    student,
    conversation: conversationResponse.body,
  };
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create({
    instance: { launchTimeout: 60000 },
  });
  process.env.MONGO_URI = mongoServer.getUri('alumni_bridge_test');
  if (/mongodb(\+srv)?:\/\/[^/]*@/i.test(process.env.MONGO_URI)) {
    throw new Error('Tests must not use a credentialed MongoDB URI');
  }
  await mongoose.connect(process.env.MONGO_URI);
});

afterEach(async () => {
  if (mongoose.connection.readyState !== 1) return;
  await Promise.all(
    Object.values(mongoose.connection.collections).map(collection => collection.deleteMany({}))
  );
  app.set('io', undefined);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

describe('health and CORS', () => {
  test('health and readiness report liveness without connection details', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.status).toBe('ok');
    expect(health.text).not.toMatch(/mongodb|127\.0\.0\.1/i);

    const ready = await request(app).get('/api/ready').expect(200);
    expect(ready.body).toEqual({ status: 'ready', database: 'connected' });
  });

  test.each([
    'http://localhost:5173',
    'http://localhost:5174',
    'https://frontend.example.com',
  ])('allows configured CORS origin %s', async (origin) => {
    const response = await request(app)
      .options('/api/auth/login')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(origin);
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  test('rejects an unknown browser origin', async () => {
    const response = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://attacker.example')
      .set('Access-Control-Request-Method', 'POST')
      .expect(403);
    expect(response.body).toEqual({
      success: false,
      message: 'Origin is not allowed by CORS',
    });
  });
});

describe('authentication', () => {
  test('registers a normalized user and preserves frontend auth fields', async () => {
    const college = await registerCollege();
    const response = await registerUser(college.body.college._id, {
      name: '  Normalized User  ',
      email: '  PERSON@Example.COM ',
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      success: true,
      entityType: 'user',
      user: { name: 'Normalized User', email: 'person@example.com', role: 'student' },
    });
    expect(response.body.token).toEqual(expect.any(String));
  });

  test('registers a college with entityType and frontend event permission state', async () => {
    const response = await registerCollege({ email: '  ADMIN@EXAMPLE.EDU ' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      entityType: 'college',
      college: { email: 'admin@example.edu', isApproved: true, entityType: 'college' },
    });
    expect(response.body.token).toEqual(expect.any(String));
  });

  test('rejects duplicate email across College then User', async () => {
    const college = await registerCollege({ email: 'same@example.com' });
    const response = await registerUser(college.body.college._id, { email: ' SAME@example.com ' });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ success: false, message: 'Email already registered' });
  });

  test('rejects duplicate email across User then College', async () => {
    const college = await registerCollege();
    await registerUser(college.body.college._id, { email: 'shared@example.com' });
    const response = await registerCollege({ email: 'SHARED@example.com' });
    expect(response.status).toBe(409);
    expect(response.body.message).toBe('Email already registered');
  });

  test('rejects invalid registration input', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: ' ',
      email: 'not-an-email',
      password: 'short',
      role: 'student',
    });
    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });

  test('logs in with normalized email and rejects invalid password', async () => {
    const college = await registerCollege();
    await registerUser(college.body.college._id, { email: 'login@example.com' });

    const login = await request(app).post('/api/auth/login').send({
      email: ' LOGIN@EXAMPLE.COM ',
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ entityType: 'user', user: { email: 'login@example.com' } });

    const invalid = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'WrongPassword!',
    });
    expect(invalid.status).toBe(401);
    expect(invalid.body.message).toBe('Invalid credentials');
  });

  test('forgot password is neutral and OTP attempts are capped without plaintext storage', async () => {
    const missing = await request(app).post('/api/auth/forgot-password').send({
      email: 'missing@example.com',
    });
    expect(missing.status).toBe(200);
    expect(missing.body.message).toBe('If an eligible account exists, an OTP will be sent');
    expect(emailUtils.sendEmail).not.toHaveBeenCalled();

    const college = await registerCollege();
    await registerUser(college.body.college._id, { email: 'otp@example.com' });
    const sent = await request(app).post('/api/auth/forgot-password').send({
      email: ' OTP@EXAMPLE.COM ',
    });
    expect(sent.status).toBe(200);
    expect(emailUtils.sendEmail).toHaveBeenCalledTimes(1);
    const rawOtp = emailUtils.otpEmailHtml.mock.calls.at(-1)[0];
    const stored = await Otp.findOne({ email: 'otp@example.com', purpose: 'password-reset' });
    expect(stored.otp).not.toBe(rawOtp);

    const wrongOtp = String((Number(rawOtp) + 1) % 1000000).padStart(6, '0');
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await request(app).post('/api/auth/verify-otp').send({
        email: 'otp@example.com',
        otp: wrongOtp,
        purpose: 'password-reset',
      });
      expect(response.status).toBe(attempt === 5 ? 429 : 400);
    }
    expect((await Otp.findById(stored._id)).attempts).toBe(5);
  });

  test('password reset consumes OTP and allows a normalized college account reset', async () => {
    await registerCollege({ email: 'reset-college@example.com' });
    await request(app).post('/api/auth/forgot-password').send({
      email: ' RESET-COLLEGE@EXAMPLE.COM ',
    }).expect(200);
    const rawOtp = emailUtils.otpEmailHtml.mock.calls.at(-1)[0];

    await request(app).post('/api/auth/reset-password').send({
      email: 'reset-college@example.com',
      otp: rawOtp,
      newPassword: 'DifferentPassword456!',
    }).expect(200);

    await request(app).post('/api/auth/reset-password').send({
      email: 'reset-college@example.com',
      otp: rawOtp,
      newPassword: 'AnotherPassword789!',
    }).expect(400);
    const login = await request(app).post('/api/auth/login').send({
      email: 'reset-college@example.com',
      password: 'DifferentPassword456!',
    });
    expect(login.status).toBe(200);
    expect(login.body.entityType).toBe('college');
  });
});

describe('entity and role authorization', () => {
  test('college cannot access user-only profile controller and receives 403', async () => {
    const college = await registerCollege();
    const response = await request(app)
      .put('/api/users/profile')
      .set(bearer(college.body.token))
      .send({ name: 'Should Not Work' });
    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
  });

  test('student cannot create a job', async () => {
    const college = await registerCollege();
    const student = await createApprovedUser(college.body.college._id);
    const response = await request(app)
      .post('/api/jobs')
      .set(bearer(student.body.token))
      .send({
        title: 'Engineer',
        company: 'Example',
        description: 'A sufficiently detailed job description.',
        type: 'job',
      });
    expect(response.status).toBe(403);
  });

  test('student cannot respond to a mentorship request', async () => {
    const college = await registerCollege();
    const student = await createApprovedUser(college.body.college._id);
    const response = await request(app)
      .put(`/api/mentorship/respond/${new mongoose.Types.ObjectId()}`)
      .set(bearer(student.body.token))
      .send({ status: 'accepted' });
    expect(response.status).toBe(403);
  });
});

describe('chat authorization', () => {
  test('non-participant cannot read or send messages, participant can send', async () => {
    const flow = await createAcceptedChat();
    const outsider = await createApprovedUser(flow.collegeId, {
      name: 'Outsider',
      email: 'outsider@example.com',
    });

    await request(app)
      .get(`/api/chat/conversations/${flow.conversation._id}/messages`)
      .set(bearer(outsider.body.token))
      .expect(403);
    await request(app)
      .post(`/api/chat/conversations/${flow.conversation._id}/messages`)
      .set(bearer(outsider.body.token))
      .send({ content: 'Unauthorized' })
      .expect(403);

    const message = await request(app)
      .post(`/api/chat/conversations/${flow.conversation._id}/messages`)
      .set(bearer(flow.student.body.token))
      .send({ content: '  Authorized message  ' });
    expect(message.status).toBe(201);
    expect(message.body.content).toBe('Authorized message');
  });

  test('rejects self-conversation and invalid participant identifiers', async () => {
    const college = await registerCollege();
    const student = await createApprovedUser(college.body.college._id);
    await request(app)
      .post('/api/chat/conversations')
      .set(bearer(student.body.token))
      .send({ participantId: student.body.user._id })
      .expect(400);
    await request(app)
      .post('/api/chat/conversations')
      .set(bearer(student.body.token))
      .send({ participantId: 'not-an-object-id' })
      .expect(400);
  });

  test('Socket.IO denies an unauthorized room join', async () => {
    const flow = await createAcceptedChat();
    const outsider = await createApprovedUser(flow.collegeId, {
      name: 'Socket Outsider',
      email: 'socket-outsider@example.com',
    });

    const httpServer = http.createServer(app);
    const ioServer = new Server(httpServer, { cors: socketCorsOptions });
    app.set('io', ioServer);
    initSocket(ioServer);
    await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();

    const client = createSocketClient(`http://127.0.0.1:${port}`, {
      auth: { token: outsider.body.token },
      transports: ['websocket'],
      reconnection: false,
    });
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });

    const acknowledgement = await new Promise((resolve) => {
      client.emit('join-conversation', flow.conversation._id, resolve);
    });
    expect(acknowledgement).toMatchObject({
      success: false,
      operation: 'join-conversation',
      message: 'Access denied',
    });

    client.disconnect();
    await new Promise(resolve => ioServer.close(resolve));
  });
});

describe('events and ownership', () => {
  test('college can create an event and student cannot', async () => {
    const college = await registerCollege();
    const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const collegeEvent = await request(app)
      .post('/api/events')
      .set(bearer(college.body.token))
      .send({
        title: 'College Event',
        description: 'An event organized by the college.',
        date: futureDate,
        location: 'Auditorium',
      });
    expect(collegeEvent.status).toBe(201);
    expect(collegeEvent.body).toMatchObject({
      organizerModel: 'College',
      collegeId: college.body.college._id,
    });

    const student = await createApprovedUser(college.body.college._id);
    await request(app)
      .post('/api/events')
      .set(bearer(student.body.token))
      .send({
        title: 'Student Event',
        description: 'Students cannot create this event.',
        date: futureDate,
      })
      .expect(403);
  });

  test('rejects duplicate and past event registration', async () => {
    const college = await registerCollege();
    const student = await createApprovedUser(college.body.college._id);
    const future = await Event.create({
      title: 'Future Event',
      description: 'A future event for registration testing.',
      date: new Date(Date.now() + 86400000),
      organizer: college.body.college._id,
      organizerModel: 'College',
      collegeId: college.body.college._id,
    });
    await request(app)
      .post(`/api/events/${future._id}/register`)
      .set(bearer(student.body.token))
      .expect(200);
    await request(app)
      .post(`/api/events/${future._id}/register`)
      .set(bearer(student.body.token))
      .expect(409);

    const past = await Event.create({
      title: 'Past Event',
      description: 'A past event for registration testing.',
      date: new Date(Date.now() - 86400000),
      organizer: college.body.college._id,
      organizerModel: 'College',
      collegeId: college.body.college._id,
    });
    await request(app)
      .post(`/api/events/${past._id}/register`)
      .set(bearer(student.body.token))
      .expect(409);
  });

  test('one alumni user cannot modify another user job', async () => {
    const college = await registerCollege();
    const owner = await createApprovedUser(college.body.college._id, {
      name: 'Job Owner',
      email: 'owner@example.com',
      role: 'alumni',
      graduationYear: 2019,
    });
    const other = await createApprovedUser(college.body.college._id, {
      name: 'Other Alumni',
      email: 'other@example.com',
      role: 'alumni',
      graduationYear: 2018,
    });
    const created = await request(app)
      .post('/api/jobs')
      .set(bearer(owner.body.token))
      .send({
        title: 'Backend Engineer',
        company: 'Example Co',
        description: 'Build and maintain production backend systems.',
        type: 'job',
        skills: ['Node.js'],
        applyLink: 'https://example.com/apply',
      });
    expect(created.status).toBe(201);

    await request(app)
      .put(`/api/jobs/${created.body._id}`)
      .set(bearer(other.body.token))
      .send({ title: 'Hijacked title' })
      .expect(404);
    expect((await Job.findById(created.body._id)).title).toBe('Backend Engineer');
  });

  test('college cannot approve a user from another college', async () => {
    const collegeA = await registerCollege({ email: 'college-a@example.com' });
    const collegeB = await registerCollege({ name: 'College B', email: 'college-b@example.com' });
    const student = await registerUser(collegeB.body.college._id, { email: 'cross@example.com' });

    await request(app)
      .put(`/api/colleges/approve/${student.body.user._id}`)
      .set(bearer(collegeA.body.token))
      .expect(403);
    const stored = await User.findById(student.body.user._id);
    expect(stored.isApproved).toBe(false);
    expect(stored.approvalStatus).toBe('pending');
  });
});
