import React, { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Download,
  FileText,
  ImagePlus,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Language } from '../types/passport';
import {
  InvoiceCurrency,
  InvoiceData,
  InvoiceItem,
  InvoiceStatus,
} from '../types/tools';

interface InvoiceMakerProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  invoiceData: InvoiceData;
  onInvoiceDataChange: (next: InvoiceData) => void;
  registerDownloadPdf?: (fn: (() => void) | null) => void;
}

type InvoiceTab = 'details' | 'items' | 'notes';

const CURRENCY_META: Record<
  InvoiceCurrency,
  { symbol: string; pdfPrefix: string; label: string }
> = {
  BDT: { symbol: '৳', pdfPrefix: 'BDT ', label: 'BDT (৳)' },
  USD: { symbol: '$', pdfPrefix: '$', label: 'USD ($)' },
  EUR: { symbol: '€', pdfPrefix: 'EUR ', label: 'EUR (€)' },
  GBP: { symbol: '£', pdfPrefix: 'GBP ', label: 'GBP (£)' },
  INR: { symbol: '₹', pdfPrefix: 'INR ', label: 'INR (₹)' },
};

const ACCENT_SWATCHES = [
  '#1D4ED8',
  '#0F172A',
  '#0F766E',
  '#15803D',
  '#B91C1C',
  '#4338CA',
];

const SAMPLE_INVOICE: InvoiceData = {
  accentColor: '#1D4ED8',
  logoDataUrl: null,
  invoiceNumber: 'INV-2026-014',
  issueDate: '2026-12-01',
  dueDate: '2026-12-10',
  currency: 'BDT',
  status: 'partial',
  businessName: 'Metro Digital & Print Studio',
  businessPhone: '+880 1712-345678',
  businessEmail: 'billing@metrodigital.example',
  businessAddress: 'Shop 12, Green Road Plaza, Dhanmondi, Dhaka 1205',
  clientName: 'Sadia Islam',
  clientPhone: '+880 1819-654321',
  clientEmail: 'sadia.islam@example.com',
  clientAddress: 'House 48, Road 11, Banani, Dhaka 1213',
  items: [
    {
      id: 'sample-1',
      description: 'Corporate Branding & Visiting Card Print (500 pcs)',
      qty: 1,
      unitPrice: 4500,
    },
    {
      id: 'sample-2',
      description: 'Biometric Staff ID Cards & Lanyards',
      qty: 25,
      unitPrice: 180,
    },
    {
      id: 'sample-3',
      description: 'Product Brochure Design & High-Res Press PDF',
      qty: 2,
      unitPrice: 1750,
    },
  ],
  discountAmount: 500,
  taxRate: 5,
  paidAmount: 6000,
  paymentTerms: 'bKash / Nagad Merchant: 01712-345678 · Bank: City Bank Ltd. (A/C: 1402-5581-902)',
  notes: 'Thank you for your business. Please reference the invoice number during payment.',
  authorizedSignatory: 'Authorized Signatory',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [29, 78, 216];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function formatMoney(amount: number, currency: InvoiceCurrency, forPdf = false): string {
  const prefix = forPdf
    ? CURRENCY_META[currency].pdfPrefix
    : `${CURRENCY_META[currency].symbol} `;
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}${formatted}`;
}

export const InvoiceMaker: React.FC<InvoiceMakerProps> = ({
  lang,
  onToggleLang,
  invoiceData,
  onInvoiceDataChange,
  registerDownloadPdf,
}) => {
  const [activeTab, setActiveTab] = useState<InvoiceTab>('details');
  const [isExporting, setIsExporting] = useState(false);

  const totals = useMemo(() => {
    const subtotal = invoiceData.items.reduce(
      (sum, item) => sum + Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.unitPrice) || 0),
      0
    );
    const discount = Math.min(subtotal, Math.max(0, Number(invoiceData.discountAmount) || 0));
    const taxable = Math.max(0, subtotal - discount);
    const taxRate = Math.max(0, Number(invoiceData.taxRate) || 0);
    const taxAmount = (taxable * taxRate) / 100;
    const grandTotal = taxable + taxAmount;
    const paid = Math.min(grandTotal, Math.max(0, Number(invoiceData.paidAmount) || 0));
    const balanceDue = Math.max(0, grandTotal - paid);

    return {
      subtotal,
      discount,
      taxAmount,
      grandTotal,
      paid,
      balanceDue,
    };
  }, [
    invoiceData.items,
    invoiceData.discountAmount,
    invoiceData.taxRate,
    invoiceData.paidAmount,
  ]);

  const updateField = <K extends keyof InvoiceData>(key: K, value: InvoiceData[K]) => {
    onInvoiceDataChange({ ...invoiceData, [key]: value });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField('logoDataUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddItem = () => {
    const nextItem: InvoiceItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: '',
      qty: 1,
      unitPrice: 0,
    };
    updateField('items', [...invoiceData.items, nextItem]);
  };

  const handleUpdateItem = (id: string, patch: Partial<InvoiceItem>) => {
    updateField(
      'items',
      invoiceData.items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    if (invoiceData.items.length <= 1) return;
    updateField(
      'items',
      invoiceData.items.filter((item) => item.id !== id)
    );
  };

  const handleFillSample = () => {
    onInvoiceDataChange({
      ...SAMPLE_INVOICE,
      accentColor: invoiceData.accentColor,
      logoDataUrl: invoiceData.logoDataUrl,
    });
  };

  const handleClearInvoice = () => {
    const today = new Date().toISOString().slice(0, 10);
    onInvoiceDataChange({
      accentColor: invoiceData.accentColor,
      logoDataUrl: null,
      invoiceNumber: 'INV-2026-001',
      issueDate: today,
      dueDate: today,
      currency: invoiceData.currency,
      status: 'unpaid',
      businessName: '',
      businessPhone: '',
      businessEmail: '',
      businessAddress: '',
      clientName: '',
      clientPhone: '',
      clientEmail: '',
      clientAddress: '',
      items: [{ id: `item-${Date.now()}`, description: '', qty: 1, unitPrice: 0 }],
      discountAmount: 0,
      taxRate: 0,
      paidAmount: 0,
      paymentTerms: '',
      notes: '',
      authorizedSignatory: 'Authorized Signatory',
    });
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const margin = 16;
      const contentW = pageW - margin * 2;
      const [ar, ag, ab] = hexToRgb(invoiceData.accentColor);

      // Top accent bar
      doc.setFillColor(ar, ag, ab);
      doc.rect(0, 0, pageW, 4, 'F');

      let y = 18;
      let headerLeftX = margin;

      if (invoiceData.logoDataUrl) {
        try {
          const imgType = invoiceData.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
          doc.addImage(invoiceData.logoDataUrl, imgType, margin, y - 2, 18, 18);
          headerLeftX = margin + 22;
        } catch {
          // Ignore malformed logo formats cleanly
        }
      }

      // Business Info (top left)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42);
      doc.text(invoiceData.businessName || 'Your Business Name', headerLeftX, y + 3);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      let leftMetaY = y + 8.5;
      const bizLines = [
        invoiceData.businessAddress,
        [invoiceData.businessPhone, invoiceData.businessEmail].filter(Boolean).join('  |  '),
      ].filter(Boolean);
      bizLines.forEach((line) => {
        const wrapped = doc.splitTextToSize(line, 92);
        doc.text(wrapped, headerLeftX, leftMetaY);
        leftMetaY += wrapped.length * 4.2;
      });

      // INVOICE header (top right)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.setTextColor(ar, ag, ab);
      doc.text('INVOICE', pageW - margin, y + 4, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`No: ${invoiceData.invoiceNumber || 'INV-001'}`, pageW - margin, y + 11, {
        align: 'right',
      });
      doc.text(`Date: ${invoiceData.issueDate || '-'}`, pageW - margin, y + 16, {
        align: 'right',
      });
      if (invoiceData.dueDate) {
        doc.text(`Due: ${invoiceData.dueDate}`, pageW - margin, y + 21, {
          align: 'right',
        });
      }

      const statusLabel =
        invoiceData.status === 'paid'
          ? 'STATUS: PAID'
          : invoiceData.status === 'partial'
          ? 'STATUS: PARTIALLY PAID'
          : 'STATUS: UNPAID';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(
        invoiceData.status === 'paid' ? 21 : invoiceData.status === 'partial' ? 180 : 185,
        invoiceData.status === 'paid' ? 128 : invoiceData.status === 'partial' ? 83 : 28,
        invoiceData.status === 'paid' ? 61 : invoiceData.status === 'partial' ? 9 : 28
      );
      doc.text(statusLabel, pageW - margin, y + 27, { align: 'right' });

      y = Math.max(leftMetaY, y + 32) + 6;
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(margin, y, pageW - margin, y);
      y += 8;

      // Bill To section
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text('BILL TO', margin, y);
      y += 5;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(invoiceData.clientName || 'Client Name', margin, y);
      y += 5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      if (invoiceData.clientAddress) {
        const addrLines = doc.splitTextToSize(invoiceData.clientAddress, 110);
        doc.text(addrLines, margin, y);
        y += addrLines.length * 4.2;
      }
      const clientContact = [invoiceData.clientPhone, invoiceData.clientEmail]
        .filter(Boolean)
        .join('  |  ');
      if (clientContact) {
        doc.text(clientContact, margin, y);
        y += 5;
      }

      y += 6;

      // Line Items Table Header
      const colDescX = margin + 3;
      const colQtyX = margin + 106;
      const colPriceX = margin + 138;
      const colTotalX = pageW - margin - 3;

      const drawTableHeader = (headerY: number) => {
        doc.setFillColor(ar, ag, ab);
        doc.rect(margin, headerY, contentW, 8.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text('#  DESCRIPTION', colDescX, headerY + 5.7);
        doc.text('QTY', colQtyX, headerY + 5.7, { align: 'right' });
        doc.text('RATE', colPriceX, headerY + 5.7, { align: 'right' });
        doc.text('AMOUNT', colTotalX, headerY + 5.7, { align: 'right' });
        return headerY + 8.5;
      };

      y = drawTableHeader(y);

      invoiceData.items.forEach((item, idx) => {
        const descText = `${idx + 1}.  ${item.description || 'Item / Service'}`;
        const wrappedDesc = doc.splitTextToSize(descText, 86);
        const rowH = Math.max(8.5, wrappedDesc.length * 4.4 + 4);

        if (y + rowH > pageH - 52) {
          doc.addPage();
          y = 18;
          y = drawTableHeader(y);
        }

        if (idx % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(margin, y, contentW, rowH, 'F');
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.2);
        doc.setTextColor(15, 23, 42);
        doc.text(wrappedDesc, colDescX, y + 5.3);

        const qty = Math.max(0, Number(item.qty) || 0);
        const rate = Math.max(0, Number(item.unitPrice) || 0);
        const lineTotal = qty * rate;

        doc.text(String(qty), colQtyX, y + 5.3, { align: 'right' });
        doc.text(formatMoney(rate, invoiceData.currency, true), colPriceX, y + 5.3, {
          align: 'right',
        });
        doc.setFont('helvetica', 'bold');
        doc.text(formatMoney(lineTotal, invoiceData.currency, true), colTotalX, y + 5.3, {
          align: 'right',
        });

        y += rowH;
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(margin, y, pageW - margin, y);
      });

      y += 8;
      if (y + 48 > pageH - 22) {
        doc.addPage();
        y = 20;
      }

      // Totals Summary Block (Right aligned)
      const summaryLeftX = pageW - margin - 76;
      const summaryValX = pageW - margin - 2;

      const drawSummaryRow = (label: string, val: string, bold = false) => {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(bold ? 10 : 9.2);
        doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
        doc.text(label, summaryLeftX, y);
        doc.text(val, summaryValX, y, { align: 'right' });
        y += 5.8;
      };

      drawSummaryRow('Subtotal', formatMoney(totals.subtotal, invoiceData.currency, true));
      if (totals.discount > 0) {
        drawSummaryRow('Discount', `-${formatMoney(totals.discount, invoiceData.currency, true)}`);
      }
      if (invoiceData.taxRate > 0) {
        drawSummaryRow(
          `VAT / Tax (${invoiceData.taxRate}%)`,
          formatMoney(totals.taxAmount, invoiceData.currency, true)
        );
      }

      doc.setFillColor(241, 245, 249);
      doc.rect(summaryLeftX - 3, y - 4, 81, 8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(ar, ag, ab);
      doc.text('Total', summaryLeftX, y + 1.2);
      doc.text(formatMoney(totals.grandTotal, invoiceData.currency, true), summaryValX, y + 1.2, {
        align: 'right',
      });
      y += 8.5;

      if (totals.paid > 0) {
        drawSummaryRow('Paid Amount', formatMoney(totals.paid, invoiceData.currency, true));
        drawSummaryRow(
          'Balance Due',
          formatMoney(totals.balanceDue, invoiceData.currency, true),
          true
        );
      }

      // Payment Terms & Notes + Signature
      let notesY = Math.max(y + 10, pageH - 54);
      if (notesY > pageH - 36) {
        notesY = y + 8;
      }

      if (invoiceData.paymentTerms || invoiceData.notes) {
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, notesY - 4, pageW - margin, notesY - 4);
      }

      let leftFootY = notesY;
      if (invoiceData.paymentTerms) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text('PAYMENT INSTRUCTIONS', margin, leftFootY);
        leftFootY += 4.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        const termLines = doc.splitTextToSize(invoiceData.paymentTerms, 108);
        doc.text(termLines, margin, leftFootY);
        leftFootY += termLines.length * 4 + 3;
      }

      if (invoiceData.notes) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        doc.text('NOTES', margin, leftFootY);
        leftFootY += 4.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        const noteLines = doc.splitTextToSize(invoiceData.notes, 108);
        doc.text(noteLines, margin, leftFootY);
      }

      // Signatory line on bottom right
      const sigY = Math.max(notesY + 14, leftFootY + 4);
      if (sigY < pageH - 12) {
        doc.setDrawColor(148, 163, 184);
        doc.line(pageW - margin - 52, sigY, pageW - margin, sigY);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text(
          invoiceData.authorizedSignatory || 'Authorized Signatory',
          pageW - margin - 26,
          sigY + 4.5,
          { align: 'center' }
        );
      }

      const safeNo = (invoiceData.invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`${safeNo}.pdf`);
    } finally {
      setIsExporting(false);
    }
  };

  useEffect(() => {
    if (!registerDownloadPdf) return;
    registerDownloadPdf(() => {
      handleDownloadPdf();
    });
    return () => registerDownloadPdf(null);
  });

  const statusText = (s: InvoiceStatus) => {
    if (lang === 'bn') {
      return s === 'paid' ? 'পরিশোধিত' : s === 'partial' ? 'আংশিক পরিশোধিত' : 'বকেয়া';
    }
    return s === 'paid' ? 'PAID' : s === 'partial' ? 'PARTIALLY PAID' : 'UNPAID';
  };

  return (
    <section className="max-w-[1360px] mx-auto px-6 py-8">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {lang === 'bn' ? 'ইনভয়েস ও বিল মেকার' : 'Professional Invoice Maker'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'ক্লায়েন্টের তথ্য, পণ্যের তালিকা, ডিসকাউন্ট ও ভ্যাট যোগ করে তাৎক্ষণিক A4 PDF বিল তৈরি করুন।'
              : 'Create itemized client invoices with automatic VAT/tax, discounts, balance due, and instant A4 PDF export.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleFillSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'স্যাম্পল বিল দিন' : 'Fill Sample Invoice'}</span>
          </button>

          <button
            type="button"
            onClick={handleClearInvoice}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'রিসেট' : 'Clear'}</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'PDF ডাউনলোড' : 'Download Invoice PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
          </button>

          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-lg"
          >
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Left Form / Right A4 Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Editor Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
          {/* Section Switch Tabs */}
          <div className="p-2 border-b border-slate-200 bg-slate-50 grid grid-cols-3 gap-1">
            {(
              [
                { id: 'details', en: 'Business & Client', bn: 'প্রতিষ্ঠান ও ক্রেতা' },
                { id: 'items', en: 'Items & Tax', bn: 'পণ্য ও হিসাব' },
                { id: 'notes', en: 'Notes & Style', bn: 'নোট ও ডিজাইন' },
              ] as Array<{ id: InvoiceTab; en: string; bn: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-2.5 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer truncate ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-5">
            {activeTab === 'details' && (
              <>
                {/* Invoice Metadata */}
                <div className="space-y-3">
                  <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {lang === 'bn' ? 'ইনভয়েস তথ্য' : 'Invoice Details'}
                  </h2>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="text-xs text-slate-600">
                        {lang === 'bn' ? 'ইনভয়েস নং' : 'Invoice Number'}
                      </span>
                      <input
                        type="text"
                        value={invoiceData.invoiceNumber}
                        onChange={(e) => updateField('invoiceNumber', e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                        placeholder="INV-2026-001"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-slate-600">
                        {lang === 'bn' ? 'মুদ্রা (Currency)' : 'Currency'}
                      </span>
                      <select
                        value={invoiceData.currency}
                        onChange={(e) =>
                          updateField('currency', e.target.value as InvoiceCurrency)
                        }
                        className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {(Object.keys(CURRENCY_META) as InvoiceCurrency[]).map((c) => (
                          <option key={c} value={c}>
                            {CURRENCY_META[c].label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs text-slate-600">
                        {lang === 'bn' ? 'তারিখ' : 'Issue Date'}
                      </span>
                      <input
                        type="date"
                        value={invoiceData.issueDate}
                        onChange={(e) => updateField('issueDate', e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs text-slate-600">
                        {lang === 'bn' ? 'পরিশোধের শেষ তারিখ' : 'Due Date'}
                      </span>
                      <input
                        type="date"
                        value={invoiceData.dueDate}
                        onChange={(e) => updateField('dueDate', e.target.value)}
                        className="mt-1 w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-xs text-slate-600">
                      {lang === 'bn' ? 'পেমেন্ট স্ট্যাটাস' : 'Payment Status'}
                    </span>
                    <select
                      value={invoiceData.status}
                      onChange={(e) => updateField('status', e.target.value as InvoiceStatus)}
                      className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="unpaid">{lang === 'bn' ? 'বকেয়া (Unpaid)' : 'Unpaid'}</option>
                      <option value="partial">
                        {lang === 'bn' ? 'আংশিক পরিশোধিত (Partial)' : 'Partially Paid'}
                      </option>
                      <option value="paid">{lang === 'bn' ? 'পরিশোধিত (Paid)' : 'Paid'}</option>
                    </select>
                  </label>
                </div>

                {/* Business (From) */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {lang === 'bn' ? 'আপনার প্রতিষ্ঠান (From)' : 'Your Business (From)'}
                    </h2>
                    <div className="flex items-center gap-2">
                      {invoiceData.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => updateField('logoDataUrl', null)}
                          className="text-[11px] text-red-600 hover:underline cursor-pointer"
                        >
                          {lang === 'bn' ? 'লোগো সরান' : 'Remove logo'}
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'লোগো দিন' : 'Upload Logo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={invoiceData.businessName}
                    onChange={(e) => updateField('businessName', e.target.value)}
                    placeholder={lang === 'bn' ? 'প্রতিষ্ঠানের নাম' : 'Business / Shop Name'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={invoiceData.businessPhone}
                      onChange={(e) => updateField('businessPhone', e.target.value)}
                      placeholder={lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone number'}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="email"
                      value={invoiceData.businessEmail}
                      onChange={(e) => updateField('businessEmail', e.target.value)}
                      placeholder={lang === 'bn' ? 'ইমেইল' : 'Email address'}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    value={invoiceData.businessAddress}
                    onChange={(e) => updateField('businessAddress', e.target.value)}
                    placeholder={lang === 'bn' ? 'দোকান / অফিসের ঠিকানা' : 'Business street address'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                {/* Client (Bill To) */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {lang === 'bn' ? 'ক্লায়েন্টের তথ্য (Bill To)' : 'Bill To (Client)'}
                  </h2>
                  <input
                    type="text"
                    value={invoiceData.clientName}
                    onChange={(e) => updateField('clientName', e.target.value)}
                    placeholder={lang === 'bn' ? 'গ্রাহকের নাম / কোম্পানি' : 'Client Name / Company'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={invoiceData.clientPhone}
                      onChange={(e) => updateField('clientPhone', e.target.value)}
                      placeholder={lang === 'bn' ? 'ফোন' : 'Client phone'}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="email"
                      value={invoiceData.clientEmail}
                      onChange={(e) => updateField('clientEmail', e.target.value)}
                      placeholder={lang === 'bn' ? 'ইমেইল' : 'Client email'}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <input
                    type="text"
                    value={invoiceData.clientAddress}
                    onChange={(e) => updateField('clientAddress', e.target.value)}
                    placeholder={lang === 'bn' ? 'ক্লায়েন্টের ঠিকানা' : 'Client address'}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}

            {activeTab === 'items' && (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {lang === 'bn' ? 'পণ্য / সেবার তালিকা' : 'Line Items'}
                  </h2>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{lang === 'bn' ? 'আইটেম যোগ' : 'Add Item'}</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {invoiceData.items.map((item, idx) => {
                    const rowTotal =
                      Math.max(0, Number(item.qty) || 0) *
                      Math.max(0, Number(item.unitPrice) || 0);
                    return (
                      <div
                        key={item.id}
                        className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-slate-500">
                            #{idx + 1} · {formatMoney(rowTotal, invoiceData.currency)}
                          </span>
                          {invoiceData.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { description: e.target.value })
                          }
                          placeholder={
                            lang === 'bn'
                              ? 'পণ্য বা সেবার বিবরণ'
                              : 'Item or service description'
                          }
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <div className="grid grid-cols-2 gap-2.5">
                          <label className="block">
                            <span className="text-[11px] text-slate-500">
                              {lang === 'bn' ? 'পরিমাণ (Qty)' : 'Quantity'}
                            </span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={item.qty}
                              onChange={(e) =>
                                handleUpdateItem(item.id, {
                                  qty: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                            />
                          </label>
                          <label className="block">
                            <span className="text-[11px] text-slate-500">
                              {lang === 'bn' ? 'দর (Rate)' : 'Unit Price'}
                            </span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.unitPrice}
                              onChange={(e) =>
                                handleUpdateItem(item.id, {
                                  unitPrice: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Discount, VAT & Paid */}
                <div className="pt-4 border-t border-slate-200 grid grid-cols-3 gap-2.5">
                  <label className="block">
                    <span className="text-[11px] text-slate-600">
                      {lang === 'bn' ? 'ছাড় (Discount)' : 'Discount'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={invoiceData.discountAmount}
                      onChange={(e) =>
                        updateField(
                          'discountAmount',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-slate-600">
                      {lang === 'bn' ? 'ভ্যাট / ট্যাক্স (%)' : 'Tax / VAT (%)'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={invoiceData.taxRate}
                      onChange={(e) =>
                        updateField(
                          'taxRate',
                          Math.max(0, Math.min(100, Number(e.target.value) || 0))
                        )
                      }
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] text-slate-600">
                      {lang === 'bn' ? 'অগ্রিম / জমা' : 'Amount Paid'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={invoiceData.paidAmount}
                      onChange={(e) =>
                        updateField(
                          'paidAmount',
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg"
                    />
                  </label>
                </div>

                {/* Live Totals Summary Bar */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>{lang === 'bn' ? 'সাব-টোটাল' : 'Subtotal'}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.subtotal, invoiceData.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-900">
                    <span>{lang === 'bn' ? 'মোট বিল' : 'Grand Total'}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.grandTotal, invoiceData.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-700 pt-1 border-t border-slate-200">
                    <span>{lang === 'bn' ? 'বাকি / বকেয়া' : 'Balance Due'}</span>
                    <span className="font-mono tabular-nums font-semibold text-blue-700">
                      {formatMoney(totals.balanceDue, invoiceData.currency)}
                    </span>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'notes' && (
              <>
                <div>
                  <span className="text-xs font-medium text-slate-700 block mb-2">
                    {lang === 'bn' ? 'ইনভয়েস থিম রঙ' : 'Invoice Accent Color'}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {ACCENT_SWATCHES.map((color) => {
                      const active =
                        invoiceData.accentColor.toUpperCase() === color.toUpperCase();
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => updateField('accentColor', color)}
                          aria-label={`Color ${color}`}
                          className={`w-8 h-8 rounded-lg border transition-transform cursor-pointer ${
                            active
                              ? 'ring-2 ring-offset-1 ring-slate-900 scale-105'
                              : 'border-slate-300 hover:scale-105'
                          }`}
                          style={{ backgroundColor: color }}
                        />
                      );
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn'
                      ? 'পেমেন্ট নির্দেশনা (বিকাশ / ব্যাংক)'
                      : 'Payment Instructions (bKash / Bank / Terms)'}
                  </span>
                  <textarea
                    rows={3}
                    value={invoiceData.paymentTerms}
                    onChange={(e) => updateField('paymentTerms', e.target.value)}
                    placeholder="e.g. bKash / Nagad / Bank account details..."
                    className="mt-1.5 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn' ? 'নোট / ধন্যবাদ বার্তা' : 'Invoice Notes'}
                  </span>
                  <textarea
                    rows={3}
                    value={invoiceData.notes}
                    onChange={(e) => updateField('notes', e.target.value)}
                    placeholder="Thank you for your business."
                    className="mt-1.5 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
                  />
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn' ? 'স্বাক্ষরকারীর পদবি' : 'Signature Label'}
                  </span>
                  <input
                    type="text"
                    value={invoiceData.authorizedSignatory}
                    onChange={(e) => updateField('authorizedSignatory', e.target.value)}
                    className="mt-1.5 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </label>
              </>
            )}
          </div>
        </div>

        {/* Right Live A4 Preview */}
        <div className="lg:col-span-7 bg-[#E2E8F0]/70 border border-slate-200 rounded-2xl p-5 sm:p-8 flex justify-center">
          <div
            id="print-sheet-target"
            className="w-full max-w-[680px] bg-white border border-slate-300 shadow-lg text-slate-900 overflow-hidden"
            style={{ minHeight: '860px' }}
          >
            {/* Accent Header Strip */}
            <div
              className="h-2 w-full"
              style={{ backgroundColor: invoiceData.accentColor }}
            />

            <div className="p-8 sm:p-10 flex flex-col justify-between h-full">
              <div>
                {/* Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-slate-200">
                  <div className="flex items-start gap-4 max-w-xs">
                    {invoiceData.logoDataUrl && (
                      <img
                        src={invoiceData.logoDataUrl}
                        alt="Business Logo"
                        className="w-14 h-14 object-contain rounded border border-slate-200 bg-white p-1 shrink-0"
                      />
                    )}
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-900 leading-tight">
                        {invoiceData.businessName ||
                          (lang === 'bn' ? 'আপনার প্রতিষ্ঠানের নাম' : 'Your Business Name')}
                      </h2>
                      {invoiceData.businessAddress && (
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                          {invoiceData.businessAddress}
                        </p>
                      )}
                      {(invoiceData.businessPhone || invoiceData.businessEmail) && (
                        <p className="mt-1 text-xs text-slate-500">
                          {[invoiceData.businessPhone, invoiceData.businessEmail]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <p
                      className="font-display text-2xl font-bold tracking-tight"
                      style={{ color: invoiceData.accentColor }}
                    >
                      INVOICE
                    </p>
                    <dl className="mt-2 space-y-0.5 text-xs text-slate-600 font-mono tabular-nums">
                      <div>
                        <span className="text-slate-400">NO: </span>
                        <span className="font-semibold text-slate-900">
                          {invoiceData.invoiceNumber || 'INV-001'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">DATE: </span>
                        <span>{invoiceData.issueDate || '-'}</span>
                      </div>
                      {invoiceData.dueDate && (
                        <div>
                          <span className="text-slate-400">DUE: </span>
                          <span>{invoiceData.dueDate}</span>
                        </div>
                      )}
                    </dl>
                    <p
                      className={`mt-2 text-[11px] font-bold tracking-wide uppercase ${
                        invoiceData.status === 'paid'
                          ? 'text-emerald-700'
                          : invoiceData.status === 'partial'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {statusText(invoiceData.status)}
                    </p>
                  </div>
                </div>

                {/* Bill To */}
                <div className="py-5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {lang === 'bn' ? 'বিল প্রাপক (BILL TO)' : 'Bill To'}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {invoiceData.clientName ||
                      (lang === 'bn' ? 'ক্লায়েন্টের নাম' : 'Client Name')}
                  </p>
                  {invoiceData.clientAddress && (
                    <p className="mt-0.5 text-xs text-slate-600">
                      {invoiceData.clientAddress}
                    </p>
                  )}
                  {(invoiceData.clientPhone || invoiceData.clientEmail) && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {[invoiceData.clientPhone, invoiceData.clientEmail]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                {/* Items Table */}
                <div className="mt-2 border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr
                        className="text-white font-semibold"
                        style={{ backgroundColor: invoiceData.accentColor }}
                      >
                        <th className="py-2.5 px-3 w-10">#</th>
                        <th className="py-2.5 px-3">
                          {lang === 'bn' ? 'বিবরণ' : 'Description'}
                        </th>
                        <th className="py-2.5 px-3 text-right w-16">
                          {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                        </th>
                        <th className="py-2.5 px-3 text-right w-28">
                          {lang === 'bn' ? 'দর' : 'Rate'}
                        </th>
                        <th className="py-2.5 px-3 text-right w-32">
                          {lang === 'bn' ? 'মোট' : 'Amount'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {invoiceData.items.map((item, idx) => {
                        const qty = Math.max(0, Number(item.qty) || 0);
                        const price = Math.max(0, Number(item.unitPrice) || 0);
                        const lineTotal = qty * price;
                        return (
                          <tr
                            key={item.id}
                            className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                          >
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">
                              {item.description ||
                                (lang === 'bn' ? 'পণ্য / সেবা' : 'Item / Service')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {qty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {formatMoney(price, invoiceData.currency)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {formatMoney(lineTotal, invoiceData.currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Totals Block */}
                <div className="mt-6 flex justify-end">
                  <div className="w-full max-w-[270px] space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>{lang === 'bn' ? 'সাব-টোটাল' : 'Subtotal'}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(totals.subtotal, invoiceData.currency)}
                      </span>
                    </div>
                    {totals.discount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>{lang === 'bn' ? 'ছাড়' : 'Discount'}</span>
                        <span className="font-mono tabular-nums text-emerald-700">
                          -{formatMoney(totals.discount, invoiceData.currency)}
                        </span>
                      </div>
                    )}
                    {invoiceData.taxRate > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>
                          {lang === 'bn'
                            ? `ভ্যাট (${invoiceData.taxRate}%)`
                            : `Tax / VAT (${invoiceData.taxRate}%)`}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(totals.taxAmount, invoiceData.currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center py-2 px-2.5 rounded-md bg-slate-100 font-bold text-sm text-slate-900">
                      <span>{lang === 'bn' ? 'সর্বমোট' : 'Total'}</span>
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: invoiceData.accentColor }}
                      >
                        {formatMoney(totals.grandTotal, invoiceData.currency)}
                      </span>
                    </div>
                    {totals.paid > 0 && (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>{lang === 'bn' ? 'পরিশোধিত' : 'Amount Paid'}</span>
                          <span className="font-mono tabular-nums">
                            {formatMoney(totals.paid, invoiceData.currency)}
                          </span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                          <span>{lang === 'bn' ? 'বকেয়া' : 'Balance Due'}</span>
                          <span className="font-mono tabular-nums text-red-700">
                            {formatMoney(totals.balanceDue, invoiceData.currency)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer Notes & Signature */}
              <div className="mt-12 pt-5 border-t border-slate-200 flex flex-wrap items-end justify-between gap-6">
                <div className="max-w-sm space-y-2.5 text-xs text-slate-600">
                  {invoiceData.paymentTerms && (
                    <div>
                      <p className="font-semibold text-slate-800">
                        {lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment Instructions'}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{invoiceData.paymentTerms}</p>
                    </div>
                  )}
                  {invoiceData.notes && (
                    <div>
                      <p className="font-semibold text-slate-800">
                        {lang === 'bn' ? 'নোট' : 'Notes'}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{invoiceData.notes}</p>
                    </div>
                  )}
                </div>

                <div className="text-center min-w-[160px] pt-6">
                  <div className="border-t border-slate-400 pt-1.5 text-xs font-medium text-slate-700">
                    {invoiceData.authorizedSignatory || 'Authorized Signatory'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
