import LotNumber from '../models/lotNumber.model.js';
import constants from '../helpers/constants.js';

const ok = (res, data, message = 'OK') => res.status(constants.HTTPS_OK || 200).json({ status: true, message, data });

const bad = (res, message, code = constants.HTTPS_BAD_REQUEST || 400) => res.status(code).json({ status: false, message });

const serverErr = (next, err) => next(err);

const createLotNumber = async (req, res, next) => {
  try {
    const customerId = String(req.body?.customerId || '').trim();
    const lotNumber = String(req.body?.lotNumber || '').trim();
    const status = String(req.body?.status || 'Active').trim();
    if (!customerId) return bad(res, 'customerId is required');
    if (!lotNumber) return bad(res, 'lotNumber is required');
    const doc = await LotNumber.create({
      customerId,
      lotNumber,
      status: status === 'Inactive' ? 'Inactive' : 'Active',
      activatedAt: status === 'Inactive' ? null : new Date(),
      inactivatedAt: status === 'Inactive' ? new Date() : null,
      createdBy: req.user?.userId || null
    });
    return ok(res, doc, 'Lot number created');
  } catch (err) {
    if (err?.code === 11000) return bad(res, 'Lot number already exists for this customer');
    return serverErr(next, err);
  }
};

const listLotNumbers = async (req, res, next) => {
  try {
    const customerId = String(req.query?.customerId || req.body?.customerId || '').trim();
    if (!customerId) return bad(res, 'customerId is required');
    const status = String(req.body?.status || '').trim();
    const q = String(req.query?.q || '').trim();
    const limit = Math.min(Number(req.query?.limit || 50), 200);
    const page = Math.max(Number(req.query?.page || 1), 1);
    const skip = (page - 1) * limit;
    const filter = { customerId, isdeleted: false };
    if (status === 'Active' || status === 'Inactive') filter.status = status;
    if (q) {
      const uq = q.toUpperCase();
      filter.lotNumber = { $regex: uq, $options: 'i' };
    }
    const [rows, total] = await Promise.all([LotNumber.find(filter).sort({ lotNumber: 1 }).skip(skip).limit(limit), LotNumber.countDocuments(filter)]);
    return ok(res, { rows, total, page, limit }, 'Lot numbers');
  } catch (err) {
    return serverErr(next, err);
  }
};

const viewLotNumber = async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return bad(res, 'id is required');

    const doc = await LotNumber.findOne({ _id: id, isdeleted: false });
    if (!doc) return bad(res, 'Lot number not found', constants.HTTPS_NOT_FOUND || 404);

    return ok(res, doc, 'Lot number');
  } catch (err) {
    return serverErr(next, err);
  }
};

const updateLotNumber = async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return bad(res, 'id is required');
    const lotNumber = req.body?.lotNumber != null ? String(req.body.lotNumber).trim() : null;
    const status = req.body?.status != null ? String(req.body.status).trim() : null;
    const doc = await LotNumber.findOne({ _id: id, isdeleted: false });
    if (!doc) return bad(res, 'Lot number not found', constants.HTTPS_NOT_FOUND || 404);
    if (lotNumber) doc.lotNumber = lotNumber;
    if (status === 'Active' || status === 'Inactive') {
      if (doc.status !== status) {
        doc.status = status;
        if (status === 'Active') {
          doc.activatedAt = new Date();
          doc.inactivatedAt = null;
        } else {
          doc.inactivatedAt = new Date();
        }
      }
    }
    doc.updatedBy = req.user?.userId || null;
    await doc.save();
    return ok(res, doc, 'Lot number updated');
  } catch (err) {
    if (err?.code === 11000) return bad(res, 'Lot number already exists for this customer');
    return serverErr(next, err);
  }
};

const setLotNumberStatus = async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    const status = String(req.body?.status || '').trim();
    if (!id) return bad(res, 'id is required');
    if (status !== 'Active' && status !== 'Inactive') return bad(res, 'status must be Active or Inactive');
    const doc = await LotNumber.findOne({ _id: id, isdeleted: false });
    if (!doc) return bad(res, 'Lot number not found', constants.HTTPS_NOT_FOUND || 404);
    if (doc.status !== status) {
      doc.status = status;
      if (status === 'Active') {
        doc.activatedAt = new Date();
        doc.inactivatedAt = null;
      } else {
        doc.inactivatedAt = new Date();
      }
      doc.updatedBy = req.user?.userId || null;
      await doc.save();
    }
    return ok(res, doc, 'Status updated');
  } catch (err) {
    return serverErr(next, err);
  }
};

const deleteLotNumber = async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    if (!id) return bad(res, 'id is required');
    const doc = await LotNumber.findOne({ _id: id, isdeleted: false });
    if (!doc) return bad(res, 'Lot number not found', constants.HTTPS_NOT_FOUND || 404);
    doc.isdeleted = true;
    doc.updatedBy = req.user?.userId || null;
    await doc.save();
    return ok(res, true, 'Lot number deleted');
  } catch (err) {
    return serverErr(next, err);
  }
};

const updateLotYield = async (req, res, next) => {
  try {
    const id = String(req.body?.id || '').trim();
    const yieldValue = req.body?.yield;
    if (!id) return bad(res, 'id is required');
    if (yieldValue === undefined || yieldValue === null || isNaN(Number(yieldValue))) {
      return bad(res, 'Valid numeric yield is required');
    }
    const doc = await LotNumber.findOne({ _id: id, isdeleted: false });
    if (!doc) return bad(res, 'Lot number not found', constants.HTTPS_NOT_FOUND || 404);
    doc.yield = Number(yieldValue);
    doc.updatedBy = req.user?.userId || null;
    await doc.save();
    return ok(res, doc, 'Yield updated');
  } catch (err) {
    return serverErr(next, err);
  }
};

export default {
  createLotNumber: createLotNumber,
  listLotNumbers: listLotNumbers,
  viewLotNumber: viewLotNumber,
  updateLotNumber: updateLotNumber,
  setLotNumberStatus: setLotNumberStatus,
  deleteLotNumber: deleteLotNumber,
  updateLotYield: updateLotYield
};
