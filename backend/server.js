
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');

const {
  securityHeaders,
  sanitizeBody,
  createRateLimiter
} = require('./middleware/security');

const User = require('./models/User');

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();

app.disable('x-powered-by');

if (process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', 1);
}

// CORS configuration
const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);

const allowedOrigins = Array.from(new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  ...configuredOrigins
]));

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
  maxAge: 600,
  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Security middleware
app.use(securityHeaders);
app.use(express.json({ limit: '5mb', strict: true }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(sanitizeBody);

// API rate limits
app.use('/api', createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: 'Too many requests. Please try again later.'
}));

app.use('/api/auth/login', createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many login attempts. Please wait 15 minutes and try again.'
}));

app.use('/api/auth/register', createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Too many registration attempts. Please try again later.'
}));

app.use('/api/auth/forgot-password', createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Too many password reset requests. Please try again later.'
}));

app.use('/api/auth/reset-password', createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many password reset attempts. Please try again later.'
}));

// Uploads
const uploadsDir = path.join(__dirname, 'uploads');

fs.mkdirSync(uploadsDir, { recursive: true });

app.use('/uploads', express.static(uploadsDir, {
  dotfiles: 'deny',
  index: false,
  maxAge: '7d'
}));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/presence', require('./routes/presence'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/products', require('./routes/products'));
app.use('/api/sales', require('./routes/sales'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/salesforce', require('./routes/salesforce'));

// Health check
app.get('/', (req, res) => {
  res.json({
    message: 'Smart Store Sales & Expense Management System API Running'
  });
});

// Global error handler
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      message: 'Request body is too large.'
    });
  }

  if (err.message === 'Origin is not allowed by CORS') {
    return res.status(403).json({
      message: 'Request origin is not allowed.'
    });
  }

  console.error('Unhandled API error:', err.message);

  return res.status(500).json({
    message: 'An unexpected server error occurred.'
  });
});

// Database configuration
const MONGO_URI = process.env.MONGO_URI ||
  'mongodb://127.0.0.1:27017/cloud-sales-management';

// JWT validation
if (
  !process.env.JWT_SECRET ||
  process.env.JWT_SECRET.length < 32 ||
  process.env.JWT_SECRET === 'replace_with_a_long_random_secret'
) {
  console.error('JWT_SECRET is missing or too short.');
  process.exit(1);
}

// One-time Super Admin bootstrap
async function bootstrapSuperAdmin() {
  // This must be explicitly enabled in Render Environment.
  if (process.env.BOOTSTRAP_ADMIN !== 'true') {
    console.log('Super Admin bootstrap is disabled.');
    return;
  }

  const adminEmail = String(process.env.ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();

  const adminPassword = process.env.ADMIN_PASSWORD || '';

  const adminName = String(
    process.env.ADMIN_NAME || 'Super Admin'
  ).trim();

  if (!adminEmail || !adminPassword || adminPassword.length < 12 || adminPassword.length > 128) {
    throw new Error(
      'Super Admin bootstrap requires a valid ADMIN_EMAIL and an ADMIN_PASSWORD of 12–128 characters.'
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error('ADMIN_EMAIL is not a valid email address.');
  }

  const existingUser = await User.findOne({
    email: adminEmail
  });

  if (existingUser) {
    if (existingUser.role !== 'admin') {
      throw new Error(
        'ADMIN_EMAIL already belongs to a non-admin account. Use a separate admin email.'
      );
    }

    console.log('Super Admin already exists. No changes made.');
    return;
  }

  const hashedPassword = await bcrypt.hash(adminPassword, 12);

  await User.create({
    name: adminName,
    email: adminEmail,
    password: hashedPassword,
    role: 'admin',
    storeName: 'Platform Administration',
    isActive: true,
    approvalStatus: 'approved',
    approvalNote: '',
    approvedAt: new Date(),
    approvedBy: null
  });

  console.log('Super Admin account created successfully.');
}

// Connect MongoDB and start server
mongoose.set('strictQuery', true);

mongoose.connect(MONGO_URI, {
  serverSelectionTimeoutMS: 10000
})
  .then(async () => {
    console.log('MongoDB Connected');

    // Preserve existing legacy store-owner accounts.
    const legacyOwners = await User.updateMany(
      {
        role: 'owner',
        approvalStatus: { $exists: false }
      },
      {
        $set: {
          approvalStatus: 'approved',
          approvalNote: '',
          approvedAt: null,
          approvedBy: null
        }
      }
    );

    if (legacyOwners.modifiedCount) {
      console.log(
        `Preserved ${legacyOwners.modifiedCount} existing store owner account(s) as approved.`
      );
    }

    // Create Super Admin only when explicitly enabled.
    await bootstrapSuperAdmin();

    const PORT = Number(process.env.PORT) || 5000;

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error('Server startup error:', err.message);
    process.exit(1);
  });

module.exports = app;
