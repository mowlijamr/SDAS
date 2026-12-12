import { Router } from 'express';

const routes = Router();
import validate from '../midlewares/validation.js';
import validateadmintoken from '../midlewares/auth.js';
import constants from '../helpers/constants.js';
import adminCtrl from '../controllers/adminuser.controller.js';

// Section Related Routes
routes.post('/createAdmin', validateadmintoken, adminCtrl.createAdminuser);
routes.post('/list', validateadmintoken, adminCtrl.listAdminuser);
routes.post('/update', validateadmintoken, adminCtrl.editAdminuser);
routes.post('/remove', validateadmintoken, adminCtrl.deleteAdminuser);
routes.post('/login', adminCtrl.Adminusrlogin);
routes.post('/refresh', adminCtrl.refreshToken);
routes.post('/logout', validateadmintoken, adminCtrl.logout);
routes.post('/dashboardinfo', validateadmintoken, adminCtrl.getDashboardinfo);

routes.get('/file/:filename', adminCtrl.sendFile);

routes.use('/', (req, res, next) => res.json({ message: 'Inside Admin User routes' }));

export default routes;
