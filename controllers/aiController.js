const Groq = require('groq-sdk');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { requireString } = require('../utils/validation');

const conversationHistory = new Map();
const MAX_HISTORY_USERS = 1000;
const MAX_HISTORY_MESSAGES = 20;
const HISTORY_TTL_MS = 30 * 60 * 1000;
const SYSTEM_MESSAGE = {
  role: 'system',
  content: 'You are an AI career assistant for Alumni Bridge, a college alumni networking platform. Help students with career guidance, skill roadmaps, interview preparation, and mentorship advice. Be concise, practical, and encouraging.',
};

let groqClient = null;
const getGroq = () => {
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
};

const cleanupHistories = () => {
  const cutoff = Date.now() - HISTORY_TTL_MS;
  for (const [userId, entry] of conversationHistory) {
    if (entry.lastAccess < cutoff) conversationHistory.delete(userId);
  }
};

const cleanupTimer = setInterval(cleanupHistories, 5 * 60 * 1000);
cleanupTimer.unref();

const getHistory = (userId) => {
  let entry = conversationHistory.get(userId);
  if (!entry) {
    if (conversationHistory.size >= MAX_HISTORY_USERS) {
      const oldest = [...conversationHistory.entries()]
        .sort((a, b) => a[1].lastAccess - b[1].lastAccess)[0];
      if (oldest) conversationHistory.delete(oldest[0]);
    }
    entry = { messages: [{ ...SYSTEM_MESSAGE }], lastAccess: Date.now() };
    conversationHistory.set(userId, entry);
  }
  entry.lastAccess = Date.now();
  return entry.messages;
};

exports.chat = asyncHandler(async (req, res) => {
  const message = requireString(req.body.message, 'Message', { max: 2000 });
  if (!process.env.GROQ_API_KEY || process.env.GROQ_API_KEY === 'your_groq_api_key_here') {
    throw new ApiError(503, 'AI service is not configured');
  }

  const history = getHistory(String(req.user._id));
  history.push({ role: 'user', content: message });
  if (history.length > MAX_HISTORY_MESSAGES + 1) {
    history.splice(1, history.length - (MAX_HISTORY_MESSAGES + 1));
  }

  try {
    const completion = await getGroq().chat.completions.create({
      model: process.env.GROQ_MODEL || 'llama3-8b-8192',
      messages: history,
      max_tokens: 1024,
    });
    const reply = completion.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('Empty provider response');
    history.push({ role: 'assistant', content: reply.slice(0, 10000) });
    if (history.length > MAX_HISTORY_MESSAGES + 1) history.splice(1, 2);
    res.json({ reply });
  } catch (error) {
    history.pop();
    console.error('AI provider request failed', { name: error.name, code: error.code, status: error.status });
    throw new ApiError(error?.status === 429 ? 503 : 502, 'AI service is temporarily unavailable');
  }
});

exports.clearHistory = asyncHandler(async (req, res) => {
  conversationHistory.delete(String(req.user._id));
  res.json({ success: true, message: 'Conversation history cleared' });
});

exports._private = { cleanupHistories, conversationHistory };
