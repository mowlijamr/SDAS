import { Router } from 'express';

const routes = Router();
import validate from '../midlewares/validation.js';
import constants from '../helpers/constants.js';
import validateadmintoken from '../midlewares/auth.js';
import validatecustomertoken from '../midlewares/authcus.js';
import lotnumberCtrl from '../controllers/lotNumber.controller.js';

routes.post('/create', validatecustomertoken, lotnumberCtrl.createLotNumber);
routes.post('/list', validatecustomertoken, lotnumberCtrl.listLotNumbers);
routes.post('/view', validatecustomertoken, lotnumberCtrl.viewLotNumber);
routes.post('/update', validatecustomertoken, lotnumberCtrl.updateLotNumber);
routes.post('/status', validatecustomertoken, lotnumberCtrl.setLotNumberStatus);
routes.post('/delete', validatecustomertoken, lotnumberCtrl.deleteLotNumber);
routes.post('/addyield', validatecustomertoken, lotnumberCtrl.updateLotYield);

routes.use('/', (req, res, next) => res.json({ message: 'Inside Lot Number Routes' }));

export default routes;
