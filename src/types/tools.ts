export type AppTool = 'passport' | 'cv' | 'nid' | 'invoice';

export type CvTemplateId = 'classic' | 'modern' | 'govt';

export interface CvExperience {
  id: string;
  role: string;
  company: string;
  period: string;
  details: string;
}

export interface CvEducation {
  id: string;
  degree: string;
  institution: string;
  year: string;
  result: string;
}

export interface CvData {
  template: CvTemplateId;
  accentColor: string;
  photoDataUrl: string | null;
  fullName: string;
  jobTitle: string;
  email: string;
  phone: string;
  address: string;
  dob: string;
  nationality: string;
  website: string;
  objective: string;
  experiences: CvExperience[];
  education: CvEducation[];
  skills: string;
  languages: string;
  references: string;
}

export interface NidSideState {
  img: HTMLImageElement | null;
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotation: number; // fine + 90-deg steps
  enhanceScan: boolean;
  brightness: number;
  contrast: number;
}

export interface NidLayoutSettings {
  arrangement: 'stacked' | 'side-by-side';
  scale: 1 | 1.25;
  showBorder: boolean;
  showLabel: boolean;
  labelText: string;
}

export type InvoiceCurrency = 'BDT' | 'USD' | 'EUR' | 'GBP' | 'INR';

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid';

export interface InvoiceItem {
  id: string;
  description: string;
  qty: number;
  unitPrice: number;
}

export interface InvoiceData {
  accentColor: string;
  logoDataUrl: string | null;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: InvoiceCurrency;
  status: InvoiceStatus;
  businessName: string;
  businessPhone: string;
  businessEmail: string;
  businessAddress: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  clientAddress: string;
  items: InvoiceItem[];
  discountAmount: number;
  taxRate: number;
  paidAmount: number;
  paymentTerms: string;
  notes: string;
  authorizedSignatory: string;
}
