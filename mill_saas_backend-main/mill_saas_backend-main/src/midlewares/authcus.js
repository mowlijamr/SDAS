import jwt from 'jsonwebtoken';

const validatecustomertoken = async (req, res, next) => {
  try {
    const token = req.headers['x-access-token'] || req.body.token || req.query.token;
    if (!token) {
      return res.status(403).send('A token is required for authentication');
    }
    const decoded = jwt.verify(token, 'admin@123', (err, data) => {
      if (err) {
        return res.status(401).send('Invalid Token');
      } else {
        if (data.scope === 'cususer') {
          if (req.body) {
            req.body.userId = data.userId;
            req.body.userName = data.userName;
          }
          req.user = {
            userId: data.userId,
            userName: data.userName
          };
          return next();
        } else {
          return res.status(401).send('Invalid Token');
        }
      }
    });
  } catch (error) {
    return res.status(401).send(error);
  }
};

export default validatecustomertoken;
