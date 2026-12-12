import { Router } from 'express';

const routes = Router();
import validate from '../midlewares/validation.js';
import constants from '../helpers/constants.js';
import validateadmintoken from '../midlewares/auth.js';
import deviceCtrl from '../controllers/devices.controller.js';
import machineCtrl from '../controllers/machine.controller.js';
import firmCtrl from '../controllers/firmware.controller.js';
import { requireDeviceApiKey } from '../midlewares/deviceAuth.middleware.js';

routes.post('/add', validateadmintoken, deviceCtrl.adDevice);
routes.post('/list', validateadmintoken, deviceCtrl.listDevices);
routes.post('/list/unprovisioned', validateadmintoken, deviceCtrl.listunprovisionedDevices);
routes.post('/handshake', deviceCtrl.handshakeDevice);
routes.post('/handshake1', requireDeviceApiKey, deviceCtrl.handshakeDevice);
routes.post('/downloadfile', deviceCtrl.downloadFile);
routes.post('/mapwithcustomer', validateadmintoken, deviceCtrl.mapDevice);
routes.post('/customer/list', validateadmintoken, deviceCtrl.listDevicesByCustomer);
routes.post('/getcota/next', machineCtrl.getlatestCota);
routes.post('/cota/report', machineCtrl.updatedCota);
routes.post('/view', validateadmintoken, deviceCtrl.deviceView);
routes.post('/fota/report', firmCtrl.updateFotaStatus);

routes.post('/login', deviceCtrl.deviceLogin);

routes.post('/updateIp', validateadmintoken, machineCtrl.updateDeviceStaticIp);

routes.use('/', (req, res, next) => res.json({ message: 'Inside Device routes' }));

export default routes;
