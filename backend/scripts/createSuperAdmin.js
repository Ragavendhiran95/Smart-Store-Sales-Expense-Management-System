const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
const User = require('../models/User');

async function main() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'Super Admin').trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set a valid ADMIN_EMAIL in backend/.env.');
  if (password.length < 12 || password.length > 128 || password === 'replace_with_a_unique_password_at_least_12_chars') throw new Error('Set ADMIN_PASSWORD to a unique private password of at least 12 characters.');
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI in backend/.env.');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') throw new Error('That email already belongs to a non-admin account. Choose a separate ADMIN_EMAIL.');
    console.log('Super Admin already exists for this email. No changes made.');
    return;
  }
  const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(12));
  await User.create({
    name, email,
    password: passwordHash, role: 'admin', storeName: 'Platform Administration',
    approvalStatus: 'approved', isActive: true
  });
  console.log(`Super Admin created for ${email}. Keep ADMIN_PASSWORD private and remove it from deployment environment after setup.`);
}

main().catch(err => { console.error(`Super Admin setup failed: ${err.message}`); process.exitCode = 1; })
  .finally(async () => { if (mongoose.connection.readyState) await mongoose.disconnect(); });
