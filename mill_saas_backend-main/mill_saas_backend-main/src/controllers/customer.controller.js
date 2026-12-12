import constants from '../helpers/constants.js';
import logger from '../helpers/logger.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import Customer from '../models/customer.model.js';
import Invoice from '../models/invoice.model.js';
import Location from '../models/cuslocation.model.js';
import CustomerUser from '../models/cususer.model.js';
import cusToken from '../models/authcustomer.model.js';
import { signAccessToken, signRefreshToken, hashToken, verifyAccessToken, verifyRefreshToken } from '../helpers/auth.helper.js';
import DevicesMap from '../models/deviceMap.model.js';
import Machines from '../models/machine.model.js';
import UserOtp from '../models/cususerOtp.model.js';
import { sendMail } from '../helpers/mail.helper.js';
import { isValidTimeZone } from '../helpers/machineReport.js';

const JWT_SECRET = 'admin@123';
const OTP_EXP_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 3;
const BCRYPT_ROUNDS = 10;

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

const addCustomer = async (req, res, next) => {
  try {
    const inputdata = req.body;
    if (inputdata.reportingTimezone && !isValidTimeZone(String(inputdata.reportingTimezone).trim())) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({
        status: false,
        message: 'reportingTimezone must be a valid IANA time zone.'
      });
    }
    if (inputdata.pan) inputdata.pan = String(inputdata.pan).toUpperCase().trim();
    if (inputdata.gstin) inputdata.gstin = String(inputdata.gstin).toUpperCase().trim();

    const doc = new Customer({
      companyName: inputdata.companyName,
      contactPerson: inputdata.contactPerson,
      email: inputdata.email,
      phone: inputdata.phone,
      gstin: inputdata.gstin,
      pan: inputdata.pan,
      registrationNumber: inputdata.registrationNumber,
      billingAddress: inputdata.billingAddress,
      shippingAddress: inputdata.shippingAddress,
      shippingSameAsBilling: inputdata.shippingSameAsBilling,
      reportingTimezone: inputdata.reportingTimezone || 'Asia/Kolkata',
      status: inputdata.status || 'Active',
      createdBy: inputdata.userId || null,
      isdeleted: false
    });
    await doc.save();
    res.status(constants.HTTPS_CREATED).json({ status: true, message: 'Customer created', data: doc });
  } catch (err) {
    return next(err);
  }
};

const editCustomer = async (req, res, next) => {
  try {
    const { recId, companyName, contactPerson, email, phone, gstin, pan, registrationNumber, billingAddress, shippingSameAsBilling, shippingAddress, reportingTimezone, status, updatedBy } = req.body;
    const current = await Customer.findOne({ _id: recId, isdeleted: false });
    if (!current) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Customer not found' });
    const update = {};
    if (companyName && companyName !== current.companyName) update.companyName = companyName;
    if (contactPerson && contactPerson !== current.contactPerson) update.contactPerson = contactPerson;
    if (gstin !== undefined && gstin !== current.gstin) update.gstin = gstin?.toUpperCase()?.trim();
    if (pan !== undefined && pan !== current.pan) update.pan = pan?.toUpperCase()?.trim();
    if (registrationNumber !== undefined && registrationNumber !== current.registrationNumber) update.registrationNumber = registrationNumber;
    if (status && status !== current.status) update.status = status;
    if (reportingTimezone !== undefined && reportingTimezone !== current.reportingTimezone) {
      const value = String(reportingTimezone).trim();
      if (!isValidTimeZone(value)) {
        return res.status(constants.HTTPS_BAD_REQUEST).json({
          status: false,
          message: 'reportingTimezone must be a valid IANA time zone.'
        });
      }
      update.reportingTimezone = value;
    }
    if (shippingSameAsBilling !== undefined && shippingSameAsBilling !== current.shippingSameAsBilling) {
      update.shippingSameAsBilling = shippingSameAsBilling;
    }
    const jsonEqual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (billingAddress && !jsonEqual(billingAddress, current.billingAddress)) {
      update.billingAddress = billingAddress;
    }
    if (shippingSameAsBilling === true) {
      update.shippingAddress = billingAddress;
    } else if (shippingAddress && !jsonEqual(shippingAddress, current.shippingAddress)) {
      update.shippingAddress = shippingAddress;
    }
    if (updatedBy) update.updatedBy = req.body.userId || null;
    if (Object.keys(update).length === 0) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'No changes detected', customer: current });
    }
    const updated = await Customer.findByIdAndUpdate(recId, { $set: update }, { new: true, runValidators: true });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer updated successfully', customer: updated });
  } catch (err) {
    return next(err);
  }
};

const deleteCustomer = async (req, res, next) => {
  try {
    const deleted = await Customer.findOneAndUpdate({ _id: req.body.identity, isdeleted: false }, { isdeleted: true }, { new: true });
    if (!deleted) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Customer not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer deleted', data: deleted });
  } catch (err) {
    return next(err);
  }
};

const suspendCustomer = async (req, res, next) => {
  try {
    const deleted = await Customer.findOneAndUpdate({ _id: req.body.identity, isdeleted: false }, { status: 'Suspended' }, { new: true });
    if (!deleted) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Customer not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer SUspended Successfully!!', data: deleted });
  } catch (err) {
    return next(err);
  }
};

const activateCustomer = async (req, res, next) => {
  try {
    const deleted = await Customer.findOneAndUpdate({ _id: req.body.identity, isdeleted: false }, { status: 'Active' }, { new: true });
    if (!deleted) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Customer not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer Activated Successfully!!', data: deleted });
  } catch (err) {
    return next(err);
  }
};

const listCustomer = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, search = '' } = req.query;

    const filter = {};
    filter.isdeleted = false;
    if (search) {
      const q = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ companyName: q }, { contactPerson: q }, { email: q }, { phone: q }, { gstin: q }, { pan: q }, { registrationNumber: q }];
    }
    const skip = (Number(page) - 1) * Number(limit);
    const [data, total] = await Promise.all([Customer.find(filter).select('-__v').sort({ createdAt: -1 }).skip(skip).limit(Number(limit)), Customer.countDocuments(filter)]);

    res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer Details Listed', total, page: Number(page), limit: Number(limit), data });
  } catch (err) {
    return next(err);
  }
};

const viewCustomer = async (req, res, next) => {
  try {
    const { identity } = req.body;
    const doc = await Customer.findById(identity).lean();
    if (!doc) {
      return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Customer not found' });
    }
    const billing = await Invoice.find({ isdeleted: false, customerId: req.body.identity });
    const users = await CustomerUser.find({ isdeleted: false, customerId: req.body.identity });
    const devices = await DevicesMap.find({ isdeleted: false, customerId: req.body.identity });
    const machines = await Machines.find({ isdeleted: false, customerId: req.body.identity });
    const locations = await Location.find({ isdeleted: false, customerId: req.body.identity });
    const result = {
      _id: doc._id,
      companyName: doc.companyName,
      contactPerson: doc.contactPerson,
      email: doc.email,
      phone: doc.phone,
      reportingTimezone: doc.reportingTimezone || 'Asia/Kolkata',
      gstin: doc.gstin ?? '',
      pan: doc.pan ?? '',
      registrationNumber: doc.registrationNumber ?? '',
      billingAddress: {
        address1: doc.billingAddress?.address1 ?? '',
        address2: doc.billingAddress?.address2 ?? '',
        city: doc.billingAddress?.city ?? '',
        state: doc.billingAddress?.state ?? '',
        pincode: doc.billingAddress?.pincode ?? '',
        country: doc.billingAddress?.country ?? 'India'
      },
      shippingSameAsBilling: !!doc.shippingSameAsBilling,
      shippingAddress: {
        address1: doc.shippingAddress?.address1 ?? '',
        address2: doc.shippingAddress?.address2 ?? '',
        city: doc.shippingAddress?.city ?? '',
        state: doc.shippingAddress?.state ?? '',
        pincode: doc.shippingAddress?.pincode ?? '',
        country: doc.shippingAddress?.country ?? 'India'
      },
      status: doc.status ?? 'Active',
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      devices: devices,
      machines: machines,
      users: users,
      billing: billing,
      locations: locations
    };
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer loaded', data: result });
  } catch (err) {
    return next(err);
  }
};

const listallCustomer = async (req, res, next) => {
  try {
    const data = await Customer.find({ isdeleted: false }).select({ _id: 1, companyName: 1 }).sort({ createdAt: -1 });
    res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Customer Details Listed', data });
  } catch (err) {
    return next(err);
  }
};

const createLocation = async (req, res, next) => {
  try {
    const { customerId, name } = req.body || {};
    if (!customerId || !name || !String(name).trim()) {
      return res.status(400).json({ status: false, message: 'customerId and name are required' });
    }
    const doc = await Location.create({
      customerId,
      locationName: String(name).trim(),
      isdeleted: false,
      createdBy: req.body.userId || null,
      updatedBy: req.body.userId || null
    });

    return res.status(201).json({
      status: true,
      message: 'Location created',
      data: doc
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ status: false, message: 'Duplicate location name.' });
    }
    next(err);
  }
};

const listLocations = async (req, res, next) => {
  try {
    const customerId = req.body.customerId;
    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }
    const filter = {
      isdeleted: false,
      customerId: customerId
    };
    const rows = await Location.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ status: true, message: 'OK', data: rows });
  } catch (err) {
    next(err);
  }
};

const deleteLocation = async (req, res, next) => {
  try {
    const id = req.body.recId;

    const doc = await Location.findOneAndUpdate({ _id: id, isdeleted: false }, { $set: { isdeleted: true, updatedBy: req.body.userId || null } }, { new: true }).lean();
    if (!doc) {
      return res.status(404).json({ status: false, message: 'Location not found' });
    }
    return res.json({ status: true, message: 'Location deleted' });
  } catch (err) {
    next(err);
  }
};

const createCustomerUser = async (req, res, next) => {
  try {
    const { customerId, name, email, phone, password } = req.body || {};
    if (!customerId || !name || !email || !phone || !password) {
      return res.status(400).json({ status: false, message: 'customerId, name, email, phone, password are required' });
    }
    const role = req.body.role || 'worker';
    if (!['admin', 'worker'].includes(role)) {
      return res.status(400).json({ status: false, message: 'role must be "admin" or "worker"' });
    }
    if (role === 'admin' && req.body.machineIds !== undefined &&
        (!Array.isArray(req.body.machineIds) || req.body.machineIds.length)) {
      return res.status(400).json({ status: false, message: 'Administrators inherit access to all customer machines.' });
    }
    const machineIds = role === 'worker'
      ? await validateAssignedMachineIds(customerId, req.body.machineIds ?? [])
      : [];
    if (machineIds === null) {
      return res.status(400).json({
        status: false,
        message: 'machineIds must contain unique machine IDs belonging to the selected customer.'
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const doc = await CustomerUser.create({
      customerId,
      name: name.trim(),
      email: String(email).toLowerCase().trim(),
      phone: String(phone).trim(),
      passwordHash,
      role,
      machineIds,
      status: 'active',
      isdeleted: false,
      createdBy: req.body.userId || null,
      updatedBy: req.body.userId || null
    });
    const data = {
      _id: doc._id,
      customerId: doc.customerId,
      name: doc.name,
      email: doc.email,
      phone: doc.phone,
      role: doc.role,
      machineIds: doc.machineIds,
      status: doc.status,
      createdAt: doc.createdAt
    };
    return res.status(201).json({ status: true, message: 'Customer user created', data });
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyValue || {})[0] || 'field';
      return res.status(409).json({ status: false, message: `Duplicate ${field}.` });
    }
    return next(err);
  }
};

const pick = (obj, fields) => Object.fromEntries(fields.map((f) => [f, obj[f]]).filter(([, v]) => v !== undefined));

async function validateAssignedMachineIds(customerId, value) {
  if (!Array.isArray(value)) return null;
  const machineIds = value.map((machineId) =>
    typeof machineId === 'string' ? machineId.trim() : ''
  );
  if (
    machineIds.some((machineId) => !machineId) ||
    new Set(machineIds).size !== machineIds.length ||
    machineIds.length > 100
  ) {
    return null;
  }
  if (!machineIds.length) return machineIds;

  const count = await Machines.countDocuments({
    customerId: String(customerId),
    machineId: { $in: machineIds },
    isdeleted: false
  });
  return count === machineIds.length ? machineIds : null;
}

const editCustomerUser = async (req, res, next) => {
  try {
    const id = req.body.recId;
    const body = req.body || {};
    if (!id) return res.status(400).json({ status: false, message: 'recId is required' });

    const currentUser = await CustomerUser.findOne({ _id: id, isdeleted: false })
      .select({ customerId: 1, role: 1, machineIds: 1 })
      .lean();
    if (!currentUser) return res.status(404).json({ status: false, message: 'User not found' });

    const update = pick(body, ['name', 'email', 'phone']);
    if (update.email) update.email = String(update.email).toLowerCase().trim();
    if (body.password) {
      update.passwordHash = await bcrypt.hash(body.password, 10);
    }
    if (body.role !== undefined) {
      if (!['admin', 'worker'].includes(body.role)) {
        return res.status(400).json({ status: false, message: 'role must be "admin" or "worker"' });
      }
      update.role = body.role;
    }
    const targetRole = update.role || currentUser.role;
    if (targetRole === 'admin') {
      if (body.machineIds !== undefined &&
          (!Array.isArray(body.machineIds) || body.machineIds.length)) {
        return res.status(400).json({ status: false, message: 'Administrators inherit access to all customer machines.' });
      }
      update.machineIds = [];
    } else if (body.machineIds !== undefined) {
      const machineIds = await validateAssignedMachineIds(currentUser.customerId, body.machineIds);
      if (machineIds === null) {
        return res.status(400).json({
          status: false,
          message: 'machineIds must contain unique machine IDs belonging to this customer.'
        });
      }
      update.machineIds = machineIds;
    }
    update.updatedBy = req.body.userId || null;
    const doc = await CustomerUser.findOneAndUpdate({ _id: id, isdeleted: false }, { $set: update }, { new: true }).lean();
    if (!doc) return res.status(404).json({ status: false, message: 'User not found' });
    const data = pick(doc, ['_id', 'customerId', 'name', 'email', 'phone', 'role', 'machineIds', 'status', 'createdAt', 'updatedAt']);
    return res.json({ status: true, message: 'Customer user updated', data });
  } catch (err) {
    if (err?.code === 11000) {
      const field = Object.keys(err.keyValue || {})[0] || 'field';
      return res.status(409).json({ status: false, message: `Duplicate ${field}.` });
    }
    return next(err);
  }
};

const deleteCustomerUser = async (req, res, next) => {
  try {
    const id = req.body.recId;
    const doc = await CustomerUser.findOneAndUpdate({ _id: id, isdeleted: false }, { $set: { isdeleted: true, status: 'inactive', updatedBy: req.body.userId || null } }, { new: true }).lean();
    if (!doc) return res.status(404).json({ status: false, message: 'User not found' });
    return res.json({ status: true, message: 'Customer user deleted' });
  } catch (err) {
    return next(err);
  }
};

const suspendCustomerUser = async (req, res, next) => {
  try {
    const id = req.body.recId;
    const action = String(req.body?.action || '').toLowerCase();
    if (!['suspend', 'activate'].includes(action)) {
      return res.status(400).json({ status: false, message: 'action must be "suspend" or "activate"' });
    }
    const status = action === 'suspend' ? 'suspended' : 'active';
    const doc = await CustomerUser.findOneAndUpdate({ _id: id, isdeleted: false }, { $set: { status, updatedBy: req.body.userId || null } }, { new: true }).lean();
    if (!doc) return res.status(404).json({ status: false, message: 'User not found' });
    const data = pick(doc, ['_id', 'customerId', 'name', 'email', 'phone', 'status']);
    return res.json({ status: true, message: `User ${action}ed`, data });
  } catch (err) {
    return next(err);
  }
};

const loginCustomerUser = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ status: false, message: 'email and password are required' });
    }
    const user = await CustomerUser.findOne({
      email: String(email).toLowerCase().trim(),
      isdeleted: false
    })
      .populate({ path: 'customerId', select: '_id companyName' })
      .lean();
    if (!user) return res.status(401).json({ status: false, message: 'Invalid credentials' });
    if (user.status !== 'active') {
      return res.status(403).json({ status: false, message: `Account is ${user.status}` });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ status: false, message: 'Invalid credentials' });
    user.fullName = user.name;
    const token = signAccessToken(user, 'cususer');
    const refreshToken = signRefreshToken(user, 'cususer');
    const hashedRefresh = hashToken(refreshToken);
    await cusToken.create({
      userId: user._id,
      token: hashedRefresh,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    const userdata = { ...user, token: token };
    delete userdata.password;
    const isProd = process.env.NODE_ENV === 'production';
    const crossSite = process.env.COOKIE_CROSS_SITE === '1' || String(process.env.COOKIE_CROSS_SITE).toLowerCase() === 'true';
    const opts = {
      httpOnly: true,
      secure: isProd,
      sameSite: crossSite ? 'none' : 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000
    };
    if (isProd && process.env.COOKIE_DOMAIN) {
      opts.domain = process.env.COOKIE_DOMAIN;
    }

    res.cookie('refresh_token', refreshToken, opts);
    const data = {
      user: pick(user, ['_id', 'customerId', 'name', 'email', 'phone', 'role', 'status'])
    };
    return res.json({ status: true, message: 'Login successful', token, data });
  } catch (err) {
    return next(err);
  }
};

const listCustomerUsers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const q = (req.query.q || '').trim();
    const status = (req.query.status || '').trim();
    const customerId = (req.body.customerId || '').trim();

    if (!customerId) {
      return res.status(400).json({ status: false, message: 'customerId is required' });
    }

    const filter = {
      ...{ isdeleted: false, customerId },
      ...(status ? { status } : {}),
      ...(q
        ? {
            $or: [{ name: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }, { phone: new RegExp(q, 'i') }]
          }
        : {})
    };
    const [rows, total] = await Promise.all([CustomerUser.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).select({ passwordHash: 0 }).lean(), CustomerUser.countDocuments(filter)]);
    return res.json({
      status: true,
      message: 'OK',
      data: rows,
      meta: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return next(err);
  }
};

const refreshToken = async (req, res, next) => {
  const refreshToken = req.cookies.refresh_token;
  if (!refreshToken) return res.status(constants.HTTPS_BAD_REQUEST).json({ message: 'Missing refresh token' });
  const hashed = hashToken(refreshToken);
  const stored = await cusToken.findOne({ token: hashed });
  if (!stored || stored.expiresAt < new Date()) {
    return res.status(constants.HTTPS_FORBIDDEN).json({ message: 'Invalid or expired refresh token' });
  }
  try {
    const payload = verifyRefreshToken(refreshToken);
    const user = await CustomerUser.findOne({ _id: payload.userId, isdeleted: false });
    if (!user) {
      const err = { status: constants.HTTPS_NOT_FOUND, message: 'User not found.' };
      return next(err);
    }
    user.fullName = user.name;
    const newAccessToken = signAccessToken(user, 'cususer');
    return res.json({ token: newAccessToken });
  } catch (err) {
    next(err);
  }
};

const logout = async (req, res, next) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    res.clearCookie('refreshToken', { httpOnly: true, secure: true, sameSite: 'Strict', path: '/api/auth/refresh' });
    if (refreshToken) {
      await cusToken.deleteOne({ token: refreshToken });
    }
    return res.json({ status: true, message: 'User Logged out successfully' });
  } catch (err) {
    next(err);
  }
};

const requestPasswordReset = async (req, res, next) => {
  try {
    const emailRaw = String(req.body?.email || '')
      .toLowerCase()
      .trim();
    if (!emailRaw) {
      return res.status(400).json({ status: false, message: 'Email is required.' });
    }
    const user = await CustomerUser.findOne({
      email: emailRaw,
      isdeleted: false,
      status: 'active'
    }).lean();
    console.log('user ', user);
    if (!user) {
      logger.info({ email: emailRaw }, 'Password reset requested for unknown email');
      return res.status(200).json({
        status: true,
        message: 'Password reset requested for unregistered email.'
      });
    }
    await UserOtp.updateMany({ email: emailRaw, purpose: 'forgot-password', used: false, isdeleted: false }, { $set: { isdeleted: true, used: true } });
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + OTP_EXP_MINUTES * 60 * 1000);
    await UserOtp.create({
      email: emailRaw,
      userId: user._id,
      code,
      purpose: 'forgot-password',
      expiresAt
    });
    const subject = 'SDAS – Password Reset OTP';
    const text = [`Dear ${user.name || 'User'},`, '', `Your SDAS password reset OTP is: ${code}`, '', `This OTP is valid for ${OTP_EXP_MINUTES} minutes.`, '', `If you did not request this, please ignore this email.`].join('\n');
    await sendMail({ to: emailRaw, subject, text });
    return res.status(200).json({
      status: true,
      message: 'If this email is registered, an OTP has been sent to your inbox.'
    });
  } catch (err) {
    console.log('Err ', err);
    return next(err);
  }
};

const resetPasswordWithOtp = async (req, res, next) => {
  try {
    const emailRaw = String(req.body?.email || '')
      .toLowerCase()
      .trim();
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();
    if (!emailRaw || !otp || !newPassword) {
      return res.status(400).json({
        status: false,
        message: 'email, otp and newPassword are required.'
      });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({
        status: false,
        message: 'Password must be at least 8 characters.'
      });
    }
    const now = new Date();
    const otpDoc = await UserOtp.findOne({
      email: emailRaw,
      code: otp,
      purpose: 'forgot-password',
      used: false,
      isdeleted: false
    })
      .sort({ createdAt: -1 })
      .exec();

    if (!otpDoc) {
      return res.status(400).json({ status: false, message: 'Invalid or expired OTP.' });
    }
    if (otpDoc.expiresAt < now) {
      otpDoc.used = true;
      otpDoc.isdeleted = true;
      await otpDoc.save();
      return res.status(400).json({ status: false, message: 'OTP has expired.' });
    }
    if (otpDoc.attempts >= OTP_MAX_ATTEMPTS) {
      otpDoc.used = true;
      otpDoc.isdeleted = true;
      await otpDoc.save();
      return res.status(400).json({
        status: false,
        message: 'OTP has been locked due to too many invalid attempts. Please request a new one.'
      });
    }
    otpDoc.attempts += 1;
    if (otpDoc.code !== otp) {
      await otpDoc.save();
      return res.status(400).json({ status: false, message: 'Invalid OTP.' });
    }
    const user = await CustomerUser.findOne({
      _id: otpDoc.userId,
      email: emailRaw,
      isdeleted: false
    }).exec();
    if (!user) {
      otpDoc.used = true;
      otpDoc.isdeleted = true;
      await otpDoc.save();
      return res.status(404).json({ status: false, message: 'User not found.' });
    }
    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    user.passwordHash = hash;
    await user.save();
    otpDoc.used = true;
    otpDoc.isdeleted = true;
    await otpDoc.save();
    logger.info({ userId: user._id }, 'Password reset via OTP');
    return res.status(200).json({
      status: true,
      message: 'Password updated successfully. You can now log in with new password.'
    });
  } catch (err) {
    return next(err);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const userId = req.body?.userId;
    if (!userId) {
      return res.status(401).json({
        status: false,
        message: 'Unauthorized – user not found in request context'
      });
    }
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        status: false,
        message: 'currentPassword and newPassword are required'
      });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({
        status: false,
        message: 'New password must be at least 8 characters long'
      });
    }
    const user = await CustomerUser.findOne({ _id: userId, isdeleted: false });
    if (!user) {
      return res.status(404).json({
        status: false,
        message: 'User not found'
      });
    }
    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(400).json({
        status: false,
        message: 'Current password is incorrect'
      });
    }
    const saltRounds = 10;
    const newHash = await bcrypt.hash(newPassword, saltRounds);
    user.passwordHash = newHash;
    await user.save();
    logger?.info?.({ userId: user._id }, 'Password changed successfully');
    return res.status(200).json({
      status: true,
      message: 'Password updated successfully'
    });
  } catch (err) {
    logger?.error?.({ err }, 'Error in changePassword');
    return next(err);
  }
};

export default {
  createCustomer: addCustomer,
  updateCustomer: editCustomer,
  removeCustomer: deleteCustomer,
  listCustomer: listCustomer,
  suspendCustomer: suspendCustomer,
  activateCustomer: activateCustomer,
  viewCustomer: viewCustomer,
  listallCustomer: listallCustomer,
  createLocation: createLocation,
  listLocations: listLocations,
  deleteLocation: deleteLocation,
  createCustomerUser: createCustomerUser,
  editCustomerUser: editCustomerUser,
  deleteCustomerUser: deleteCustomerUser,
  suspendCustomerUser: suspendCustomerUser,
  loginCustomerUser: loginCustomerUser,
  listCustomerUsers: listCustomerUsers,
  refreshToken: refreshToken,
  logout: logout,
  requestPasswordReset: requestPasswordReset,
  resetPasswordWithOtp: resetPasswordWithOtp,
  changePassword: changePassword
};
