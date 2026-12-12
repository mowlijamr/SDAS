import jwt from 'jsonwebtoken';
import crypto from 'crypto';

const ACCESS_SECRET = 'admin@123';
const REFRESH_SECRET = '321@nimda';

export const signAccessToken = (user, scope) =>
  jwt.sign(
    {
      userId: user._id,
      email: user.email,
      name: user.fullName,
      scope: scope
    },
    ACCESS_SECRET,
    { expiresIn: '1h' }
  );

export const signRefreshToken = (user, scope) =>
  jwt.sign(
    {
      userId: user._id,
      email: user.email,
      name: user.fullName,
      scope: scope
    },
    REFRESH_SECRET,
    { expiresIn: '7d' }
  );

export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export const verifyAccessToken = (token) => jwt.verify(token, ACCESS_SECRET);

export const verifyRefreshToken = (token) => jwt.verify(token, REFRESH_SECRET);
