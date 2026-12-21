const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const { securityHeaders, sanitizeBody, createRateLimiter } = require('./middleware/security');
const User = require('./models/User');

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

// Configure CORS before parsers/security middleware so preflight and error responses
// always receive the correct headers. Keep local development origins enabled even
// when additional deployment origins are configured in .env.
const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',').map(value => value.trim()).filter(Boolean);
const allowedOrigins = Array.from(new Set([
  'http://localhost:3000', 'http://127.0.0.1:3000', ...configuredOrigins
]));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
  maxAge: 600,
  optionsSuccessStatus: 204
}));
app.options('*', cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
  maxAge: 600,
  optionsSuccessStatus: 204
}));

// Security headers and strict request parsing.
app.use(securityHeaders);
app.use(express.json({ limit: '5mb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(sanitizeBody);

// General API throttling plus stricter limits on credential/reset endpoints.
app.use('/api', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 600, message: 'Too many requests. Please try again later.' }));
app.use('/api/auth/login', createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Please wait 15 minutes and try again.' }));
app.use('/api/auth/register', createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many registration attempts. Please try again later.' }));
app.use('/api/auth/forgot-password', createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5, message: 'Too many password reset requests. Please try again later.' }));
app.use('/api/auth/reset-password', createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10, message: 'Too many password reset attempts. Please try again later.' }));

// Persist owner profile images locally; keep uploads served as static URLs.
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir, { dotfiles: 'deny', index: false, maxAge: '7d' }));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/products', require('./routes/products'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/salesforce', require('./routes/salesforce'));

app.get('/', (req, res) => res.json({ message: 'Smart Store Sales & Expense Management System API Running' }));

// Do not expose stack traces, database details, or internal error messages.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request body is too large.' });
  if (err.message === 'Origin is not allowed by CORS') return res.status(403).json({ message: 'Request origin is not allowed.' });
  console.error('Unhandled API error:', err.message);
  return res.status(500).json({ message: 'An unexpected server error occurred.' });
});

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/cloud-sales-management';
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET === 'replace_with_a_long_random_secret') {
  console.error('JWT_SECRET is missing or too short. Set a private random secret of at least 32 characters in backend/.env.');
  process.exit(1);
}

mongoose.set('strictQuery', true);
mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 10000 })
  .then(async () => {
    console.log('MongoDB Connected');
    // Backfill only legacy store-owner records with no approval field. Existing owners stay approved.
    const legacyOwners = await User.updateMany(
      { role: 'owner', approvalStatus: { $exists: false } },
      { $set: { approvalStatus: 'approved', approvalNote: '', approvedAt: null, approvedBy: null } }
    );
    if (legacyOwners.modifiedCount) console.log(`Preserved ${legacyOwners.modifiedCount} existing store owner account(s) as approved.`);
    const PORT = Number(process.env.PORT) || 5000;
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch(err => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });

module.exports = app;
