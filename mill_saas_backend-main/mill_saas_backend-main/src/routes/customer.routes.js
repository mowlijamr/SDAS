import { Router } from 'express';

const routes = Router();
import validate from '../midlewares/validation.js';
import constants from '../helpers/constants.js';
import validateadmintoken from '../midlewares/auth.js';
import validatecustomertoken from '../midlewares/authcus.js';
import custoCtrl from '../controllers/customer.controller.js';
import billingCtrl from '../controllers/billing.controller.js';

// Customer Routes
routes.post('/create', validateadmintoken, custoCtrl.createCustomer);
routes.post('/list', validateadmintoken, custoCtrl.listCustomer);
routes.post('/list/all', validateadmintoken, custoCtrl.listallCustomer);
routes.post('/update', validateadmintoken, custoCtrl.updateCustomer);
routes.post('/remove', validateadmintoken, custoCtrl.removeCustomer);
routes.post('/suspend', validateadmintoken, custoCtrl.suspendCustomer);
routes.post('/activate', validateadmintoken, custoCtrl.activateCustomer);
routes.post('/view', validateadmintoken, custoCtrl.viewCustomer);

// Billing Routes
routes.post('/bill/create', validateadmintoken, billingCtrl.addBill);
routes.post('/bill/confirm', validateadmintoken, billingCtrl.confirmBill);
routes.post('/bill/edit', validateadmintoken, billingCtrl.updateBill);
routes.post('/bill/delete', validateadmintoken, billingCtrl.deleteBill);
routes.post('/bill/list/all', validateadmintoken, billingCtrl.listallBill);
routes.post('/bill/list/one', validateadmintoken, billingCtrl.listcusBill);
routes.post('/bill/view', validateadmintoken, billingCtrl.viewBill);
routes.post('/payment/log', validateadmintoken, billingCtrl.addPayment);
routes.post('/bill/stats', validateadmintoken, billingCtrl.billMetrics);

// Location Routes
routes.post('/loca/create', validateadmintoken, custoCtrl.createLocation);
routes.post('/loca/list', validateadmintoken, custoCtrl.listLocations);
routes.post('/loca/cuslist', validatecustomertoken, custoCtrl.listLocations);
routes.post('/loca/delete', validateadmintoken, custoCtrl.deleteLocation);

// Location Routes
routes.post('/user/add', validateadmintoken, custoCtrl.createCustomerUser);
routes.post('/user/list', validateadmintoken, custoCtrl.listCustomerUsers);
routes.post('/user/delete', validateadmintoken, custoCtrl.deleteCustomerUser);
routes.post('/user/update', validateadmintoken, custoCtrl.editCustomerUser);
routes.post('/user/suspend', validateadmintoken, custoCtrl.suspendCustomerUser);
routes.post('/user/login', custoCtrl.loginCustomerUser);
routes.post('/user/logout', validatecustomertoken, custoCtrl.logout);
routes.post('/user/refresh', custoCtrl.refreshToken);
routes.post('/user/forget/request', custoCtrl.requestPasswordReset);
routes.post('/user/forgot/reset', custoCtrl.resetPasswordWithOtp);
routes.post('/user/change', validatecustomertoken, custoCtrl.changePassword);

routes.use('/', (req, res, next) => res.json({ message: 'Inside Customer routes' }));

export default routes;
