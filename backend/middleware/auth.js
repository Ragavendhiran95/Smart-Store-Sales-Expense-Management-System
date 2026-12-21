const jwt = require('jsonwebtoken');
const User = require('../models/User');

module.exports = async function (req, res, next) {
  const header = req.header('Authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token, authorization denied' });
  }
  try {
    const decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded || !decoded.id) return res.status(401).json({ message: 'Token is not valid' });
    const account = await User.findById(decoded.id).select('_id role ownerId staffId isActive name email approvalStatus');
    if (!account || account.isActive === false) {
      return res.status(401).json({ message: 'Account is inactive or no longer exists. Please contact the owner.' });
    }
    if (account.role === 'admin' && req.baseUrl !== '/api/admin' && !(req.baseUrl === '/api/auth' && req.path === '/me')) {
      return res.status(403).json({ message: 'Super Admin accounts cannot access store workspaces.' });
    }
    if (account.role === 'staff') {
      const owner = await User.findById(account.ownerId).select('_id isActive approvalStatus');
      if (!owner || owner.isActive === false || (owner.approvalStatus && owner.approvalStatus !== 'approved')) {
        return res.status(403).json({ message: 'This store is not currently available. Please contact the store owner.' });
      }
    }
    if (account.role !== 'admin' && account.role === 'owner' && account.approvalStatus !== 'approved') {
      return res.status(403).json({ message: 'This store is awaiting admin approval.' });
    }
    const ownerId = account.role === 'owner' ? account._id : account.ownerId;
    if (account.role !== 'admin' && !ownerId) return res.status(403).json({ message: 'Store account is not available.' });
    req.user = { id: String(account._id), role: account.role, ownerId: ownerId ? String(ownerId) : null, staffId: account.staffId || '', name: account.name, email: account.email, sessionId: decoded.sessionId || null };
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Token is not valid' });
  }
};
