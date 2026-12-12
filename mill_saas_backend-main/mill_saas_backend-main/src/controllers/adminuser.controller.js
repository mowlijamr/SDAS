import constants from '../helpers/constants.js';
import logger from '../helpers/logger.js';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { signAccessToken, signRefreshToken, hashToken, verifyAccessToken, verifyRefreshToken } from '../helpers/auth.helper.js';
import AdminUser from '../models/adusers.model.js';
import Customer from '../models/customer.model.js';
import DevicesMap from '../models/deviceMap.model.js';
import Devices from '../models/devices.model.js';
import DeviceData from '../models/MachineReading.js';
import Invoice from '../models/invoice.model.js';
import Token from '../models/authadmin.model.js';
import path from 'path';
import fs from 'fs';
const JWT_SECRET = 'admin@123';

const createAdminuser = async (req, res, next) => {
  try {
    const { fullName, email, phone, password, role, status, createdBy } = req.body;
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const user = new AdminUser({
      fullName,
      email,
      phone,
      passwordHash,
      role,
      status,
      createdBy
    });
    await user.save();
    return res.status(constants.HTTPS_CREATED).json({ status: true, message: 'User created successfully', data: user });
  } catch (err) {
    return next(err);
  }
};

const editAdminuser = async (req, res, next) => {
  try {
    const updates = req.body;
    const user = await AdminUser.findOne({ _id: req.body.recId, isdeleted: false });
    if (!user) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'User not found' });
    let changed = false;
    const updateData = {};

    ['fullName', 'role', 'status'].forEach((field) => {
      if (updates[field] !== undefined && updates[field] !== String(user[field])) {
        updateData[field] = updates[field];
        changed = true;
      }
    });
    if (!changed) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'No changes detected', user: user });
    }
    updateData.updatedBy = req.body.userId || null;
    const updatedUser = await AdminUser.findByIdAndUpdate({ _id: req.body.recId }, { $set: updateData }, { new: true }).select('-passwordHash');
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'User details updated successfully', data: updatedUser });
  } catch (err) {
    return next(err);
  }
};

const deleteAdminuser = async (req, res, next) => {
  try {
    const deleted = await AdminUser.findOneAndUpdate({ _id: req.body.identity, isdeleted: false }, { isdeleted: true }, { new: true });
    if (!deleted) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'User not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'User Deleted successfully', data: deleted });
  } catch (err) {
    return next(err);
  }
};

const listAdminuser = async (req, res, next) => {
  try {
    let { page = 1, limit = 10 } = req.query;
    page = Number(page);
    limit = Number(limit);

    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([AdminUser.find({ isdeleted: false }).select('-passwordHash').sort({ createdAt: -1 }).skip(skip).limit(limit), AdminUser.countDocuments({ isdeleted: false })]);

    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      message: 'User details listed successfully',
      data: users,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    });
  } catch (err) {
    return next(err);
  }
};

const Adminusrlogin = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await AdminUser.findOne({ email, isdeleted: false });
    if (!user) return res.status(constants.HTTPS_UNAUTHORISED).json({ status: false, message: 'Invalid credentials' });
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) return res.status(constants.HTTPS_UNAUTHORISED).json({ status: false, message: 'Invalid credentials' });
    const token = signAccessToken(user, 'admin');
    const refreshToken = signRefreshToken(user, 'admin');
    const hashedRefresh = hashToken(refreshToken);
    await Token.create({
      userId: user._id,
      token: hashedRefresh,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    const userdata = { ...user.toJSON(), token: token };
    delete userdata.password;
    const isProd = process.env.NODE_ENV === 'production';
    const crossSite = process.env.COOKIE_CROSS_SITE === '1' || String(process.env.COOKIE_CROSS_SITE).toLowerCase() === 'true';
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: crossSite ? 'none' : 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      message: 'Login successful',
      token,
      data: { id: user._id, fullName: user.fullName, email: user.email, role: user.role }
    });
  } catch (err) {
    return next(err);
  }
};

const refreshToken = async (req, res, next) => {
  const refreshToken = req.cookies.refresh_token;
  if (!refreshToken) return res.status(constants.HTTPS_BAD_REQUEST).json({ message: 'Missing refresh token' });
  const hashed = hashToken(refreshToken);
  const stored = await Token.findOne({ token: hashed });
  if (!stored || stored.expiresAt < new Date()) {
    return res.status(constants.HTTPS_FORBIDDEN).json({ message: 'Invalid or expired refresh token' });
  }
  try {
    const payload = verifyRefreshToken(refreshToken);
    const user = await AdminUser.findOne({ _id: payload.userId, isdeleted: false });
    if (!user) {
      const err = { status: constants.HTTPS_NOT_FOUND, message: 'User not found.' };
      return next(err);
    }
    const newAccessToken = signAccessToken(user, 'admin');
    return res.json({ token: newAccessToken });
  } catch (err) {
    console.log('err ', err);
    next(err);
  }
};

const logout = async (req, res, next) => {
  try {
    const refreshToken = req.cookies.refreshToken;
    res.clearCookie('refreshToken', { httpOnly: true, secure: true, sameSite: 'Strict', path: '/api/auth/refresh' });
    if (refreshToken) {
      await Token.deleteOne({ token: refreshToken });
    }
    return res.json({ status: true, message: 'User Logged out successfully' });
  } catch (err) {
    next(err);
  }
};

const getDashboardinfo = async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit || 5), 50);
    const from = Number(startOfCurrentMonthMs());
    const to = Number(Date.now());
    const customersPromise = (async () => {
      const [total, recentRaw, linkCounts] = await Promise.all([
        Customer.countDocuments({ isdeleted: false }),
        Customer.find({ isdeleted: false }).select('companyName email status createdAt').sort({ createdAt: -1 }).limit(limit).lean(),
        DevicesMap.aggregate([{ $match: { isdeleted: false, status: 'linked' } }, { $group: { _id: { $toString: '$customerId' }, devicesCount: { $sum: 1 } } }])
      ]);
      const countMap = new Map(linkCounts.map((r) => [r._id, r.devicesCount]));
      const recentCustomers = recentRaw.map((c) => ({
        _id: c._id,
        companyName: c.companyName,
        email: c.email,
        status: c.status || 'Active',
        devicesCount: countMap.get(String(c._id)) || 0,
        createdAt: c.createdAt
      }));
      return { totalCustomers: total, recentCustomers };
    })();
    const onlinePromise = (async () => {
      const nowMs = Date.now();
      const thresholdMs = 300 * 1000;
      const agg = await DeviceData.aggregate([
        {
          $group: {
            _id: '$deviceId',
            lastTs: {
              $max: { $ifNull: ['$deviceTimestampRaw', { $toLong: '$createdAt' }] }
            }
          }
        },
        {
          $project: {
            online: { $lte: [{ $subtract: [nowMs, '$lastTs'] }, thresholdMs] }
          }
        },
        {
          $group: {
            _id: null,
            onlineCount: { $sum: { $cond: ['$online', 1, 0] } }
          }
        }
      ]);
      return { devicesOnline: agg?.[0]?.onlineCount || 0 };
    })();
    const recentDevicesPromise = (async () => {
      const rows = await Devices.aggregate([
        { $match: { isdeleted: false } },
        { $sort: { createdAt: -1 } },
        { $limit: limit },
        {
          $lookup: {
            from: 'devicelinks',
            localField: 'deviceId',
            foreignField: 'deviceId',
            as: 'link'
          }
        },
        { $unwind: { path: '$link', preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: 'customers',
            let: { cid: '$link.customerId' },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: [
                      '$_id',
                      {
                        $cond: [{ $eq: [{ $type: '$$cid' }, 'objectId'] }, '$$cid', { $toObjectId: '$$cid' }]
                      }
                    ]
                  }
                }
              },
              { $project: { _id: 1, companyName: 1 } }
            ],
            as: 'customer'
          }
        },
        { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 1,
            deviceId: 1,
            serialNumber: 1,
            modelNumber: 1,
            status: 1,
            createdAt: 1,
            location: '$link.location',
            customerId: '$link.customerId',
            customerName: '$customer.companyName'
          }
        }
      ]);
      const recentDevices = rows.map((d) => ({
        _id: d._id,
        id: d.deviceId,
        alias: d.serialNumber || '',
        model: d.modelNumber || '',
        status: d.status || 'Created',
        customerName: d.customerName || '—',
        location: d.location || '—',
        createdAt: d.createdAt
      }));
      return { recentDevices };
    })();
    const pendingInvoicesPromise = Invoice.countDocuments({
      isdeleted: false,
      billDate: { $gte: from, $lte: to },
      amountDue: { $gt: 0 },
      status: { $ne: 'cancelled' }
    });
    const monthlyRevenueAggPromise = Invoice.aggregate([
      {
        $match: {
          isdeleted: false,
          status: { $ne: 'cancelled' },
          billDate: { $gte: from, $lte: to }
        }
      },
      { $group: { _id: null, monthlyRevenue: { $sum: '$totalAmount' } } }
    ]);
    const [{ totalCustomers, recentCustomers }, { devicesOnline }, { recentDevices }, pendingInvoices, monthlyRevenueAgg] = await Promise.all([customersPromise, onlinePromise, recentDevicesPromise, pendingInvoicesPromise, monthlyRevenueAggPromise]);
    const monthlyRevenue = monthlyRevenueAgg.length ? Number(monthlyRevenueAgg[0].monthlyRevenue.toFixed(2)) : 0;
    return res.status(200).json({
      status: true,
      message: 'Dashboard info successful',
      from,
      to,
      totalCustomers,
      devicesOnline,
      pendingInvoices,
      monthlyRevenue,
      recentCustomers,
      recentDevices
    });
  } catch (err) {
    return next(err);
  }
};

const startOfCurrentMonthMs = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
};

const sendFile = async (req, res, next) => {
  try {
    const fileName = String(req.params.filename || '').trim();
    if (!/^[a-zA-Z0-9._-]+\.pdf$/i.test(fileName)) {
      return res.status(400).send('Invalid file name');
    }
    const reportsDir = path.join(process.cwd(), 'uploads', 'reports');
    const filePath = path.join(reportsDir, fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('File not found');
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  } catch (err) {
    console.error(err);
    res.status(500).send('Unable to fetch file');
  }
};

export default {
  createAdminuser: createAdminuser,
  editAdminuser: editAdminuser,
  deleteAdminuser: deleteAdminuser,
  listAdminuser: listAdminuser,
  Adminusrlogin: Adminusrlogin,
  getDashboardinfo: getDashboardinfo,
  refreshToken: refreshToken,
  logout: logout,
  sendFile: sendFile
};
