import mongoose from 'mongoose';

const lineItemSchema = new mongoose.Schema(
  {
    planName: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    lineTotal: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    mode: {
      type: String,
      required: true,
      enum: ['cash', 'upi', 'bank_transfer', 'cheque', 'card', 'online_payment', 'other']
    },
    amount: { type: Number, required: true, min: 0.01 },
    paymentDate: { type: Date, required: true },
    referenceNumber: { type: String, required: true, trim: true },
    notes: { type: String, trim: true, default: '' },
    loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' }
  },
  { _id: true, timestamps: true }
);

const invoiceSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'customer', required: true },
    invoiceNumber: { type: String, unique: true },
    billDate: { type: Number, required: true },
    periodFrom: { type: Number, required: true },
    periodTo: { type: Number, required: true },
    items: { type: [lineItemSchema], validate: (v) => v.length > 0 },
    taxMode: { type: String, enum: ['IGST', 'CGST_SGST'], required: true },
    igstRate: { type: Number },
    cgstRate: { type: Number },
    sgstRate: { type: Number },
    subTotal: { type: Number, required: true, min: 0 },
    taxAmount: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    payments: { type: [paymentSchema], default: [] },
    amountPaid: { type: Number, required: true, default: 0 },
    amountDue: { type: Number, required: true },
    status: {
      type: String,
      enum: ['draft', 'confirmed', 'partially_paid', 'paid', 'cancelled'],
      default: 'draft'
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    isdeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

invoiceSchema.index({ customerId: 1, billDate: -1 });
invoiceSchema.index({ _id: 1, isdeleted: 1 });

const Invoice = mongoose.model('bill', invoiceSchema);
export default Invoice;
