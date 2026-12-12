import { Router } from 'express';
import constants from '../helpers/constants.js';

const routes = Router();

import adminRoute from './aduser.routes.js';
import tenantRoute from './customer.routes.js';
import deviceRoute from './device.routes.js';
import machineRoute from './machine.routes.js';
import lotnumberRoute from './lotnumber.routes.js';

//HealthCheck
routes.post('/healthcheck', (req, res) => {
  try {
    return res.status(constants.HTTPS_SUCCESS).send({ status: true, message: `CMMS API works!` });
  } catch (error) {
    return res.status(constants.HTTPS_INTERNAL_ERROR).send({ status: false, message: `Error in CMMS API!`, error: error });
  }
});

// Other Routes
routes.use('/admin', adminRoute);
routes.use('/daily', adminRoute);
routes.use('/cust', tenantRoute);
routes.use('/devices', deviceRoute);
routes.use('/machines', machineRoute);
routes.use('/lot', lotnumberRoute);

export default routes;
