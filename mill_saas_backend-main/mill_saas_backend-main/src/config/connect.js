import mongoose from 'mongoose';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AdminUser from '../models/adusers.model.js';
import Customer from '../models/customer.model.js';
import CustomerUser from '../models/cususer.model.js';
import logger from '../helpers/logger.js';

dotenv.config();

let memoryServer;

const seedDemoAccounts = async () => {
  const email = 'admin@sdas.com';
  const password = 'Admin@123';
  const existing = await AdminUser.findOne({ email, isdeleted: false });
  if (!existing) {
    const passwordHash = await bcrypt.hash(password, 10);
    await AdminUser.create({
      fullName: 'SDAS Administrator',
      email,
      phone: '+919999999999',
      passwordHash,
      role: 'admin',
      status: 'active'
    });
  }

  const demoCustomer = await Customer.findOne({ email: 'demo.customer@sdas.com', isdeleted: false });
  const customer =
    demoCustomer ||
    (await Customer.create({
      companyName: 'SDAS Demo Customer',
      contactPerson: 'Demo User',
      email: 'demo.customer@sdas.com',
      phone: '9999999998',
      billingAddress: {
        address1: '1 Demo Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        country: 'India'
      },
      shippingAddress: {
        address1: '1 Demo Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
        country: 'India'
      },
      shippingSameAsBilling: true,
      status: 'Active'
    }));

  const customerUserEmail = 'demo@sdas.com';
  const existingCustomerUser = await CustomerUser.findOne({ email: customerUserEmail, isdeleted: false });
  if (!existingCustomerUser) {
    const passwordHash = await bcrypt.hash('Demo@123', 10);
    await CustomerUser.create({
      customerId: customer._id,
      name: 'SDAS Demo User',
      email: customerUserEmail,
      phone: '9999999997',
      passwordHash,
      role: 'admin',
      status: 'active'
    });
  }
};

const connectDB = async () => {
  try {
    let mongoUri;
    let useLocalDatabase = false;
    if (process.env.MONGO_URI) {
      mongoUri = process.env.MONGO_URI;
    } else if (process.env.DBUSER && process.env.PASSWORD && process.env.HOST && process.env.DATABASE) {
      mongoUri = `mongodb+srv://${process.env.DBUSER}:${process.env.PASSWORD}@${process.env.HOST}/${process.env.DATABASE}?authSource=admin&replicaSet=sdasClusters&tls=true`;
    } else {
      memoryServer = await MongoMemoryServer.create();
      mongoUri = memoryServer.getUri();
      useLocalDatabase = true;
      logger.info('Using local in-memory MongoDB for development');
    }
    await mongoose.connect(mongoUri);
    if (useLocalDatabase) await seedDemoAccounts();
    logger.info(`Database Connected Successfully!!`);
  } catch (err) {
    logger.error(`Database connection error: ${err}`);
    throw err;
  }
};

export default connectDB;
