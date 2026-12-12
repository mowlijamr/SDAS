import mongoose from 'mongoose';

const addressSchema = new mongoose.Schema(
  {
    address1: { type: String, required: true, trim: true },
    address2: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{6}$/, 'Please enter a valid 6-digit pincode']
    },
    country: { type: String, required: true, trim: true, default: 'India' }
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true, minlength: 2 },
    contactPerson: { type: String, required: true, trim: true, minlength: 2 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [/.+@.+\..+/, 'Please enter a valid email address']
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: [/^\d{10}$/, 'Please enter a valid 10-digit phone number']
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      match: [/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, 'Invalid GSTIN']
    },
    pan: {
      type: String,
      trim: true,
      uppercase: true,
      match: [/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, 'Invalid PAN']
    },
    registrationNumber: { type: String, trim: true },
    billingAddress: { type: addressSchema, required: true },
    shippingAddress: { type: addressSchema, required: true },
    shippingSameAsBilling: { type: Boolean, default: true },
    reportingTimezone: {
      type: String,
      trim: true,
      default: 'Asia/Kolkata',
      validate: {
        validator: (value) => {
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
            return true;
          } catch {
            return false;
          }
        },
        message: 'Please enter a valid IANA reporting time zone.'
      }
    },
    status: { type: String, required: true, default: 'Active', enum: ['Active', 'Inactive', 'Suspended'] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'adminuser' },
    isdeleted: { type: Boolean, default: false }
  },
  { timestamps: true }
);

customerSchema.index({ _id: 1, isdeleted: 1 });
const Customer = mongoose.model('customer', customerSchema);
export default Customer;
