import mongoose from 'mongoose';

const UNITS = ['kg', 'ton'];
const PROTOCOLS = ['modbus-tcp'];

const FunctionBlockSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: Number, required: true, enum: [1, 2, 3, 4, 5, 6, 7, 8] },
    fields: {
      type: [
        {
          fieldName: {
            type: String,
            required: true,
            trim: true,
            enum: ['liveWeight', 'accumulatedWeight', 'setValue', 'lotNumber']
          },
          startAddress: { type: Number, required: true, min: 0, max: 999999 },
          count: { type: Number, required: true, min: 1, max: 125 },
          logic: {
            type: String,
            required: true,
            enum: ['addition', 'concatenation', 'concatenationSigned'],
            default: 'addition'
          }
        }
      ],
      default: []
    },
    tags: [
      {
        key: { type: String, required: true, trim: true }, // e.g., "weight", "rpm"
        offset: { type: Number, required: true, min: 0 }, // register offset within block
        width: { type: Number, default: 1, min: 1, max: 4 }, // number of 16-bit regs
        dataType: { type: String, default: 'uint16', trim: true }, // 'int16','uint32','float32','bcd', etc.
        scale: { type: Number, default: 1 }, // multiply factor
        unit: { type: String, default: '' } // optional engineering unit
      }
    ]
  },
  { _id: false }
);

const CommConfigSchema = new mongoose.Schema(
  {
    protocol: { type: String, enum: PROTOCOLS, default: 'modbus-tcp', index: true },
    host: { type: String, required: true, trim: true },
    port: { type: Number, required: true, min: 1, max: 65535, default: 502 },
    functionBlocks: { type: [FunctionBlockSchema], default: [] }
  },
  { _id: false }
);

const MachineSchema = new mongoose.Schema(
  {
    customerId: { type: String, required: true, index: true },
    machineId: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    location: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    maxCapacity: { type: Number, default: null },
    unit: { type: String, enum: UNITS, default: 'kg' },
    imagePath: { type: String, default: null },
    deviceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Device', required: true, index: true },
    deviceId: { type: String, required: true },
    comm: { type: CommConfigSchema, required: true },
    status: { type: String, enum: ['Created', 'Active', 'Inactive'], default: 'Created', index: true },
    isyield: { type: Boolean, default: false },
    yieldValue: { type: String, default: null },
    isdeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: String, default: null, ref: 'user' },
    updatedBy: { type: String, default: null, ref: 'user' }
  },
  { timestamps: true }
);

MachineSchema.index({ tenantId: 1, customerId: 1, name: 1 }, { unique: false });
MachineSchema.index({ tenantId: 1, primaryDeviceId: 1 });
const Machines = mongoose.model('machine', MachineSchema);
export default Machines;
