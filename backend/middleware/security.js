// Lightweight security middleware; no additional runtime packages required.
const buckets = new Map();

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Cache-Control', 'no-store');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

function cleanMongoKeys(value) {
  if (Array.isArray(value)) return value.map(cleanMongoKeys);
  if (!value || typeof value !== 'object') return value;
  const clean = {};
  for (const [key, child] of Object.entries(value)) {
    // Prevent client-supplied MongoDB operators and dotted field paths.
    if (key.startsWith('$') || key.includes('.')) continue;
    clean[key] = cleanMongoKeys(child);
  }
  return clean;
}

function sanitizeBody(req, res, next) {
  if (req.body && typeof req.body === 'object') req.body = cleanMongoKeys(req.body);
  next();
}

function createRateLimiter({ windowMs, max, message }) {
  return (req, res, next) => {
    const now = Date.now();
    const identity = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${windowMs}:${max}:${identity}`;
    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    res.setHeader('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ message });
    }
    // Bound memory use on long-running single-process installations.
    if (buckets.size > 10000) {
      for (const [ip, item] of buckets) if (now >= item.resetAt) buckets.delete(ip);
    }
    next();
  };
}

module.exports = { securityHeaders, sanitizeBody, createRateLimiter };
