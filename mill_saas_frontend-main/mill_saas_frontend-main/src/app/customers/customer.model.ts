export interface CompanyInfo {
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  gstin: string;
  pan: string;
  registrationNumber: string;
  billingAddress: string;
  shippingAddress: string;
  status: string;
}

export interface LocationInfo {
  locationName: string;
}

export interface Device {
  id: string;
  deviceRef?: { _id: string } | string | null;
  deviceId: string;
  serialNumber: string;
  modelNumber: string;
  softwareVersion: string;
  status: string;
}

export interface Machine {
  name: string;
  machineId: string;
  location: string;
  deviceId: string;
  status: 'active' | 'offline';
}

export interface CustomerUser {
  name: string;
  email: string;
  phone: string;
  status: 'Active' | 'Inactive';
}

export interface BillingSummary {
  id: string;
  invoiceNumber: string;
  billDate: string;
  periodFrom: string;
  periodTo: string;
  items: Array<{
    planName: string;
    description: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  taxMode: string;
  cgstRate?: number;
  sgstRate?: number;
  subTotal: number;
  taxAmount: number;
  totalAmount: number;
  amountPaid: number;
  amountDue: number;
  status: 'draft' | 'pending' | 'partially_paid' | 'paid' | 'overdue' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface Customer {
  id: string;
  company: CompanyInfo;
  devices: Device[];
  machines: Machine[];
  users: CustomerUser[];
  billing: BillingSummary[];
  locations: LocationInfo[];
}
