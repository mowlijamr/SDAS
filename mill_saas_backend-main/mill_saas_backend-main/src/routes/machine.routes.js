import { Router } from 'express';

const routes = Router();
import validate from '../midlewares/validation.js';
import constants from '../helpers/constants.js';
import validateadmintoken from '../midlewares/auth.js';
import validatecustomertoken from '../midlewares/authcus.js';

import machineCtrl from '../controllers/machine.controller.js';
import firmwareCtrl from '../controllers/firmware.controller.js';
import sdCardCtrl from '../controllers/sdCard.controller.js';
import machineReportsCtrl from '../controllers/machineReports.controller.js';

routes.post('/add', validateadmintoken, machineCtrl.addmachine);
routes.post('/list', validateadmintoken, machineCtrl.listMachines);
routes.post('/cuslist', validatecustomertoken, machineCtrl.listMachines);
routes.post('/list/cus', validatecustomertoken, machineCtrl.listMachinescus);

routes.post('/view', validatecustomertoken, machineCtrl.getoneMachine);
routes.post('/stats', validatecustomertoken, machineCtrl.getMachinestats);
routes.post('/dashboard', validatecustomertoken, machineCtrl.getCustomerDashboard);
routes.post('/edit', validateadmintoken, machineCtrl.editMachine);
routes.post('/delete', validateadmintoken, machineCtrl.deleteMachine);

routes.post('/fota/firmware/upload', validateadmintoken, firmwareCtrl.uploadFirmwareMw, firmwareCtrl.uploadFirmware);
routes.post('/fota/firmware/list', validateadmintoken, firmwareCtrl.listFirmware);
routes.post('/fota/push', validateadmintoken, firmwareCtrl.pushFota);

routes.post('/updatelot', validatecustomertoken, machineCtrl.upsertMachineLotNumber);
routes.post('/rtm', validatecustomertoken, machineCtrl.latestPerMachine);
routes.post('/report', validatecustomertoken, machineCtrl.listByTimeRange);
routes.get('/reports/machines', validatecustomertoken, machineReportsCtrl.listMachines);
routes.get('/reports/data', validatecustomertoken, machineReportsCtrl.generateReport);
routes.get('/reports/admin/machines', validateadmintoken, machineReportsCtrl.listAdminMachines);
routes.get('/reports/admin/data', validateadmintoken, machineReportsCtrl.generateAdminReport);
routes.get('/reports/admin/pdf', validateadmintoken, machineReportsCtrl.generateAdminReportPdf);
routes.get('/sdcard/machines', validatecustomertoken, sdCardCtrl.listMachines);
routes.get('/sdcard/status', validatecustomertoken, sdCardCtrl.connectionStatus);
routes.get('/sdcard/records', validatecustomertoken, sdCardCtrl.listRecords);

routes.use('/', (req, res) => res.status(404).json({
  status: false,
  message: 'Machine endpoint not found.'
}));

export default routes;
