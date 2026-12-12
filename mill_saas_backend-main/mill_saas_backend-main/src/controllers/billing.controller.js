import constants from '../helpers/constants.js';
import logger from '../helpers/logger.js';
import Customer from '../models/customer.model.js';
import Invoice from '../models/invoice.model.js';
import Counter from '../models/counter.model.js';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

const startOfCurrentMonthMs = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
};

export const getNextInvoiceNumber = async () => {
  const counter = await Counter.findOneAndUpdate({ name: 'invoice' }, { $inc: { seq: 1 } }, { new: true, upsert: true });

  const year = new Date().getFullYear();
  const padded = String(counter.seq).padStart(5, '0');
  return `INV-${year}-${padded}`;
};

const computeTotals = ({ items, taxMode, igstRate, cgstRate, sgstRate }) => {
  const subTotal = round2(items.reduce((s, it) => s + Number(it.quantity) * Number(it.unitPrice), 0));

  let taxAmount = 0;
  if (taxMode === 'IGST') {
    taxAmount = round2(subTotal * (Number(igstRate) / 100));
  } else if (taxMode === 'CGST_SGST') {
    taxAmount = round2(subTotal * ((Number(cgstRate) + Number(sgstRate)) / 100));
  }
  const totalAmount = round2(subTotal + taxAmount);
  return { subTotal, taxAmount, totalAmount };
};

const createBill = async (req, res, next) => {
  try {
    let { customerId, billDate, periodFrom, periodTo, items = [], taxMode, igstRate, cgstRate, sgstRate, createdBy } = req.body;
    if (periodFrom > periodTo) return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'periodFrom cannot be after periodTo' });
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'At least one line item is required' });
    }
    for (const [i, it] of items.entries()) {
      if (!it.planName || !it.description) {
        return res.status(400).json({ error: `items[${i}] requires planName and description` });
      }
      if (!(Number(it.quantity) > 0)) {
        return res.status(400).json({ error: `items[${i}].quantity must be > 0` });
      }
      if (!(Number(it.unitPrice) >= 0)) {
        return res.status(400).json({ error: `items[${i}].unitPrice must be >= 0` });
      }
    }
    if (!['IGST', 'CGST_SGST'].includes(taxMode)) {
      return res.status(400).json({ error: 'taxMode must be IGST or CGST_SGST' });
    }
    if (taxMode === 'IGST') {
      igstRate = igstRate ?? 18;
      cgstRate = undefined;
      sgstRate = undefined;
    } else {
      cgstRate = cgstRate ?? 9;
      sgstRate = sgstRate ?? 9;
      igstRate = undefined;
    }
    const normalizedItems = items.map((it) => ({
      planName: String(it.planName).trim(),
      description: String(it.description).trim(),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unitPrice),
      lineTotal: round2(Number(it.quantity) * Number(it.unitPrice))
    }));
    const { subTotal, taxAmount, totalAmount } = computeTotals({
      items: normalizedItems,
      taxMode,
      igstRate,
      cgstRate,
      sgstRate
    });

    const tol = 0.01;
    if (Math.abs(subTotal - Number(req.body.subTotal)) > tol) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: `Invalid subTotal. Expected ${subTotal}, got ${req.body.subTotal}` });
    }
    if (Math.abs(taxAmount - Number(req.body.taxAmount)) > tol) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: `Invalid taxAmount. Expected ${taxAmount}, got ${req.body.taxAmount}` });
    }
    if (Math.abs(totalAmount - Number(req.body.totalAmount)) > tol) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: `Invalid totalAmount. Expected ${totalAmount}, got ${req.body.totalAmount}` });
    }
    const invoiceNumber = await getNextInvoiceNumber();
    const invoice = new Invoice({
      customerId,
      invoiceNumber,
      billDate,
      periodFrom,
      periodTo,
      items: normalizedItems,
      taxMode,
      igstRate,
      cgstRate,
      sgstRate,
      subTotal,
      taxAmount,
      totalAmount,
      payments: [],
      amountPaid: 0,
      amountDue: totalAmount,
      status: 'draft',
      createdBy
    });
    await invoice.save();
    return res.status(constants.HTTPS_CREATED).json({ status: true, message: 'Invoice created', data: invoice, id: invoice._id, totals: { subTotal, taxAmount, totalAmount } });
  } catch (err) {
    return next(err);
  }
};

const editBill = async (req, res, next) => {
  try {
    const invoiceId = req.body.recId;
    const { billDate, periodFrom, periodTo, items, taxMode, igstRate, cgstRate, sgstRate } = req.body;
    const inv = await Invoice.findOne({ _id: invoiceId, isdeleted: false });
    if (!inv) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Invoice not found' });

    if (inv.status !== 'draft') {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'Only draft invoices can be edited' });
    }
    const patch = {};
    let normalizedItems = inv.items;
    if (Array.isArray(items)) {
      if (items.length === 0) return res.status(400).json({ error: 'At least one line item is required' });
      normalizedItems = items.map((it, i) => {
        if (!it?.planName || !it?.description) {
          throw new Error(`items[${i}] requires planName and description`);
        }
        if (!(Number(it.quantity) > 0)) throw new Error(`items[${i}].quantity must be > 0`);
        if (!(Number(it.unitPrice) >= 0)) throw new Error(`items[${i}].unitPrice must be >= 0`);
        return {
          planName: String(it.planName).trim(),
          description: String(it.description).trim(),
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          lineTotal: round2(Number(it.quantity) * Number(it.unitPrice))
        };
      });
      patch.items = normalizedItems;
    }
    let mode = inv.taxMode;
    let iRate = inv.igstRate;
    let cRate = inv.cgstRate;
    let sRate = inv.sgstRate;

    if (taxMode !== undefined) {
      if (!['IGST', 'CGST_SGST'].includes(taxMode)) return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'taxMode must be IGST or CGST_SGST' });
      mode = taxMode;
      if (mode === 'IGST') {
        iRate = igstRate ?? iRate ?? 18;
        cRate = undefined;
        sRate = undefined;
      } else {
        cRate = cgstRate ?? cRate ?? 9;
        sRate = sgstRate ?? sRate ?? 9;
        iRate = undefined;
      }
      patch.taxMode = mode;
      patch.igstRate = iRate;
      patch.cgstRate = cRate;
      patch.sgstRate = sRate;
    } else {
      if (mode === 'IGST' && igstRate !== undefined) {
        iRate = igstRate;
        patch.igstRate = iRate;
        patch.cgstRate = undefined;
        patch.sgstRate = undefined;
      }
      if (mode === 'CGST_SGST' && (cgstRate !== undefined || sgstRate !== undefined)) {
        cRate = cgstRate ?? cRate ?? 9;
        sRate = sgstRate ?? sRate ?? 9;
        patch.cgstRate = cRate;
        patch.sgstRate = sRate;
        patch.igstRate = undefined;
      }
    }
    const { subTotal, taxAmount, totalAmount } = computeTotals({
      items: normalizedItems,
      taxMode: mode,
      igstRate: iRate,
      cgstRate: cRate,
      sgstRate: sRate
    });

    patch.subTotal = subTotal;
    patch.taxAmount = taxAmount;
    patch.totalAmount = totalAmount;
    patch.amountDue = round2(totalAmount - (inv.amountPaid || 0));
    patch.updatedBy = req.body.userId;

    const updated = await Invoice.findByIdAndUpdate(invoiceId, { $set: patch }, { new: true });
    return res.status(constants.HTTPS_SUCCESS).json({ status: false, message: 'Invoice updated', data: updated });
  } catch (err) {
    return next(err);
  }
};

const removeBill = async (req, res, next) => {
  try {
    const invoiceId = req.body.identity;
    const deleted = await Invoice.findOneAndUpdate({ _id: invoiceId, isdeleted: false }, { isdeleted: true }, { new: true });
    if (!deleted) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Invoice not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Invoice deleted', data: deleted });
  } catch (err) {
    return next(err);
  }
};

const viewBill = async (req, res, next) => {
  try {
    const invoiceId = req.body.recId;
    const inv = await Invoice.findOne({ _id: invoiceId, isdeleted: false }).populate('customerId', 'companyName contactPerson email billingAddress');
    if (!inv) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Invoice not found' });
    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Bill details retrieved', data: inv });
  } catch (err) {
    return next(err);
  }
};

const listallBill = async (req, res, next) => {
  try {
    let { page = 1, limit = 20, status, search } = req.query;
    page = Number(page);
    limit = Math.min(Number(limit), 100);
    const filter = { isdeleted: false };
    if (status) filter.status = status;
    const [data, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('customerId', 'companyName contactPerson email'),
      Invoice.countDocuments(filter)
    ]);

    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'Bills listing successfull ', total, page, limit, data });
  } catch (err) {
    return next(err);
  }
};

const listcusBill = async (req, res, next) => {
  try {
    const customerId = req.body.identity;
    let { page = 1, limit = 20, status } = req.query;

    page = Number(page);
    limit = Math.min(Number(limit), 100);

    const filter = { isdeleted: false, customerId };
    if (status) filter.status = status;
    const [data, total] = await Promise.all([
      Invoice.find(filter)
        .sort({ billDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Invoice.countDocuments(filter)
    ]);

    return res.status(constants.HTTPS_SUCCESS).json({ status: true, message: 'customer bills listed successfuly!!', total, page, limit, data });
  } catch (err) {
    return next(err);
  }
};

const confirmBill = async (req, res, next) => {
  try {
    const invoiceId = req.body.recId;

    const invoice = await Invoice.findOne({ _id: invoiceId, isdeleted: false });
    if (!invoice) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Invoice not found' });

    if (invoice.status === 'confirmed') {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'Invoice is already confirmed' });
    }

    invoice.status = 'confirmed';
    await invoice.save();

    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      message: 'Invoice confirmed successfully',
      data: invoice,
      invoice: {
        id: invoice._id,
        status: invoice.status
      }
    });
  } catch (err) {
    return next(err);
  }
};

const logPayment = async (req, res, next) => {
  try {
    const invoiceId = req.body.recId;
    const { mode, amount, paymentDate, referenceNumber, notes, loggedBy } = req.body;
    const invoice = await Invoice.findOne({ _id: invoiceId, isdeleted: false });
    if (!invoice) return res.status(constants.HTTPS_NOT_FOUND).json({ status: false, message: 'Invoice not found' });
    if (invoice.status === 'cancelled') {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'Cannot log payment for a cancelled invoice' });
    }
    const payAmt = Number(amount);
    if (!(payAmt > 0)) return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: 'Payment amount must be > 0' });

    if (payAmt > invoice.amountDue) {
      return res.status(constants.HTTPS_BAD_REQUEST).json({ status: false, message: `Payment exceeds due amount (${invoice.amountDue})` });
    }
    invoice.payments.push({
      mode,
      amount: payAmt,
      paymentDate,
      referenceNumber,
      notes,
      loggedBy: req.body.userId
    });
    invoice.amountPaid = round2(invoice.amountPaid + payAmt);
    invoice.amountDue = round2(invoice.totalAmount - invoice.amountPaid);
    if (invoice.amountDue === 0) invoice.status = 'paid';
    else invoice.status = 'partially_paid';

    await invoice.save();
    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      message: 'Payment logged successfully',
      data: invoice
    });
  } catch (err) {
    return next(err);
  }
};

const getMonthlyInvoiceMetrics = async (req, res, next) => {
  try {
    const from = Number(startOfCurrentMonthMs());
    const to = Number(Date.now());
    const totalInvoicesPromise = Invoice.countDocuments({
      isdeleted: false,
      billDate: { $gte: from, $lte: to }
    });
    const pendingPaymentsPromise = Invoice.countDocuments({
      isdeleted: false,
      billDate: { $gte: from, $lte: to },
      amountDue: { $gt: 0 },
      status: { $ne: 'cancelled' }
    });
    const outstandingAggPromise = Invoice.aggregate([
      {
        $match: {
          isdeleted: false,
          billDate: { $gte: from, $lte: to },
          status: { $ne: 'cancelled' }
        }
      },
      { $group: { _id: null, outstanding: { $sum: '$amountDue' } } }
    ]);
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
    const [totalInvoices, pendingPayments, outstandingAgg, monthlyRevenueAgg] = await Promise.all([totalInvoicesPromise, pendingPaymentsPromise, outstandingAggPromise, monthlyRevenueAggPromise]);
    const outstanding = outstandingAgg.length ? Number(outstandingAgg[0].outstanding.toFixed(2)) : 0;
    const monthlyRevenue = monthlyRevenueAgg.length ? Number(monthlyRevenueAgg[0].monthlyRevenue.toFixed(2)) : 0;
    return res.status(constants.HTTPS_SUCCESS).json({
      status: true,
      from,
      to,
      monthlyRevenue,
      totalInvoices,
      pendingPayments,
      outstanding
    });
  } catch (err) {
    return next(err);
  }
};

export default {
  addBill: createBill,
  updateBill: editBill,
  deleteBill: removeBill,
  viewBill: viewBill,
  listallBill: listallBill,
  listcusBill: listcusBill,
  confirmBill: confirmBill,
  addPayment: logPayment,
  billMetrics: getMonthlyInvoiceMetrics
};
