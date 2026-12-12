import jwt from 'jsonwebtoken';

const validateadmintoken = async (req, res, next) => {
  try {
    const token = req.headers['x-access-token'] || req.body?.token || req.query?.token;
    if (!token) {
      return res.status(403).json({ status: false, message: 'A token is required for authentication' });
    }
    jwt.verify(token, 'admin@123', (err, data) => {
      if (err) {
        return res.status(401).json({ status: false, message: 'Invalid Token' });
      }
      if (data?.scope === 'admin') {
        if (req.body && typeof req.body === 'object') {
          req.body.userId = data.userId;
          req.body.userName = data.userName;
        }
        req.user = {
          userId: data.userId,
          userName: data.userName
        };
        return next();
      }
      return res.status(401).json({ status: false, message: 'Invalid Token' });
    });
  } catch (error) {
    return res.status(401).json({ status: false, message: error?.message || 'Authentication failed' });
  }
};

export default validateadmintoken;
