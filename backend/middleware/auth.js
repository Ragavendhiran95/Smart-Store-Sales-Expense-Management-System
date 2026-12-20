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
    const account = await User.findById(decoded.id).select('_id role ownerId staffId isActive name email');
    if (!account || account.isActive === false) {
      return res.status(401).json({ message: 'Account is inactive or no longer exists. Please contact the owner.' });
    }
    const ownerId = account.role === 'owner' ? account._id : account.ownerId;
    if (!ownerId) return res.status(403).json({ message: 'Store account is not available.' });
    req.user = { id: String(account._id), role: account.role, ownerId: String(ownerId), staffId: account.staffId || '', name: account.name, email: account.email };
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Token is not valid' });
  }
};
