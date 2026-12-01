import React, { useEffect, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Download,
  FileText,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { Language } from '../types/passport';
import { CvData, CvTemplateId } from '../types/tools';
import {
  CvAiTone,
  generateFreeAiSummary,
  polishFreeAiExperienceDetails,
  suggestFreeAiSkills,
} from '../utils/freeAiCvHelper';

interface CvMakerProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  passportPhotoDataUrl: string | null;
  cvData: CvData;
  onCvDataChange: (next: CvData) => void;
  registerDownloadPdf?: (fn: (() => void) | null) => void;
}

type EditorSection = 'personal' | 'summary' | 'experience' | 'education' | 'style';

const SAMPLE_CV: CvData = {
  template: 'classic',
  accentColor: '#1E3A8A',
  photoDataUrl: null,
  fullName: 'Tanvir Ahmed',
  jobTitle: 'Operations & Administrative Executive',
  email: 'tanvir.ahmed@example.com',
  phone: '+880 1711-000000',
  address: 'House 24, Road 6, Dhanmondi, Dhaka 1205',
  dob: '14 May 1997',
  nationality: 'Bangladeshi',
  website: 'linkedin.com/in/tanvir-ahmed',
  objective:
    'Detail-oriented operations executive with 4+ years of experience in administrative coordination, vendor management, and financial reporting. Seeking to contribute strong organizational discipline and process efficiency.',
  experiences: [
    {
      id: 'exp-1',
      role: 'Senior Administrative Officer',
      company: 'Apex Logistics Ltd., Dhaka',
      period: 'Jan 2023 – Present',
      details:
        'Coordinated daily operations across 3 regional hubs, streamlined procurement documentation, and reduced monthly reporting turnaround by 30%.',
    },
    {
      id: 'exp-2',
      role: 'Operations Coordinator',
      company: 'Horizon Textiles Group',
      period: 'Mar 2021 – Dec 2022',
      details:
        'Managed vendor invoices, staff attendance records, and compliance documentation for 120+ employees.',
    },
  ],
  education: [
    {
      id: 'edu-1',
      degree: 'Master of Business Administration (MBA)',
      institution: 'University of Dhaka',
      year: '2020',
      result: 'CGPA 3.68 / 4.00',
    },
    {
      id: 'edu-2',
      degree: 'Bachelor of Business Administration (BBA)',
      institution: 'University of Dhaka',
      year: '2019',
      result: 'CGPA 3.55 / 4.00',
    },
  ],
  skills:
    'MS Excel & Reporting, Office Administration, Procurement & Inventory, Business Communication, Record Management',
  languages: 'Bengali (Native), English (Fluent)',
  references: 'Available upon request.',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [30, 58, 138];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const CvMaker: React.FC<CvMakerProps> = ({
  lang,
  onToggleLang,
  passportPhotoDataUrl,
  cvData,
  onCvDataChange,
  registerDownloadPdf,
}) => {
  const [section, setSection] = useState<EditorSection>('personal');
  const [aiTone, setAiTone] = useState<CvAiTone>('corporate');
  const [isExporting, setIsExporting] = useState(false);

  const updateField = <K extends keyof CvData>(key: K, value: CvData[K]) => {
    onCvDataChange({ ...cvData, [key]: value });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField('photoDataUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUsePassportPhoto = () => {
    if (passportPhotoDataUrl) {
      updateField('photoDataUrl', passportPhotoDataUrl);
    }
  };

  const handleLoadSample = () => {
    onCvDataChange({
      ...SAMPLE_CV,
      template: cvData.template,
      accentColor: cvData.accentColor,
      photoDataUrl: cvData.photoDataUrl || passportPhotoDataUrl,
    });
  };

  const handleDownloadPdf = async () => {
    setIsExporting(true);
    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const [ar, ag, ab] = hexToRgb(cvData.accentColor);
      const photoSrc = cvData.photoDataUrl || passportPhotoDataUrl;

      const ensureSpace = (yPos: number, needed: number): number => {
        if (yPos + needed > pageH - 16) {
          doc.addPage();
          return 18;
        }
        return yPos;
      };

      if (cvData.template === 'modern') {
        // Two-column Modern PDF
        const sideW = 64;
        doc.setFillColor(244, 246, 250);
        doc.rect(0, 0, sideW, pageH, 'F');
        doc.setFillColor(ar, ag, ab);
        doc.rect(0, 0, sideW, 5, 'F');

        let sy = 16;
        if (photoSrc) {
          try {
            doc.addImage(photoSrc, 'JPEG', 17, sy, 30, 36.6);
            doc.setDrawColor(203, 213, 225);
            doc.rect(17, sy, 30, 36.6);
            sy += 44;
          } catch {
            sy += 4;
          }
        }

        const drawSideHeading = (title: string) => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.setTextColor(ar, ag, ab);
          doc.text(title.toUpperCase(), 8, sy);
          sy += 2;
          doc.setDrawColor(203, 213, 225);
          doc.line(8, sy, sideW - 8, sy);
          sy += 5;
        };

        const drawSideText = (text: string) => {
          if (!text.trim()) return;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(51, 65, 85);
          const lines = doc.splitTextToSize(text, sideW - 16);
          doc.text(lines, 8, sy);
          sy += lines.length * 4 + 2.5;
        };

        drawSideHeading('Contact');
        drawSideText(cvData.phone);
        drawSideText(cvData.email);
        drawSideText(cvData.address);
        drawSideText(cvData.website);
        sy += 3;

        if (cvData.dob || cvData.nationality) {
          drawSideHeading('Personal');
          if (cvData.dob) drawSideText(`DOB: ${cvData.dob}`);
          if (cvData.nationality) drawSideText(`Nationality: ${cvData.nationality}`);
          sy += 3;
        }

        if (cvData.skills.trim()) {
          drawSideHeading('Skills');
          cvData.skills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .forEach((sk) => drawSideText(`• ${sk}`));
          sy += 3;
        }

        if (cvData.languages.trim()) {
          drawSideHeading('Languages');
          drawSideText(cvData.languages);
        }

        // Main Right Column
        const mx = sideW + 10;
        const mw = pageW - mx - 14;
        let my = 20;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.setTextColor(15, 23, 42);
        doc.text(cvData.fullName || 'Your Name', mx, my);
        my += 6.5;

        if (cvData.jobTitle) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(11);
          doc.setTextColor(ar, ag, ab);
          doc.text(cvData.jobTitle, mx, my);
          my += 8;
        }

        const drawMainHeading = (title: string) => {
          my = ensureSpace(my, 14);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.setTextColor(ar, ag, ab);
          doc.text(title.toUpperCase(), mx, my);
          my += 2;
          doc.setDrawColor(ar, ag, ab);
          doc.line(mx, my, pageW - 14, my);
          my += 5.5;
        };

        if (cvData.objective.trim()) {
          drawMainHeading('Profile');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(51, 65, 85);
          const lines = doc.splitTextToSize(cvData.objective, mw);
          doc.text(lines, mx, my);
          my += lines.length * 4.4 + 5;
        }

        if (cvData.experiences.length > 0) {
          drawMainHeading('Experience');
          for (const exp of cvData.experiences) {
            my = ensureSpace(my, 20);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(15, 23, 42);
            doc.text(exp.role || 'Role', mx, my);
            if (exp.period) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.5);
              doc.setTextColor(100, 116, 139);
              doc.text(exp.period, pageW - 14, my, { align: 'right' });
            }
            my += 4.5;
            if (exp.company) {
              doc.setFont('helvetica', 'italic');
              doc.setFontSize(9);
              doc.setTextColor(71, 85, 105);
              doc.text(exp.company, mx, my);
              my += 4.5;
            }
            if (exp.details) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(9);
              doc.setTextColor(51, 65, 85);
              const lines = doc.splitTextToSize(exp.details, mw);
              doc.text(lines, mx, my);
              my += lines.length * 4.2 + 4;
            }
          }
        }

        if (cvData.education.length > 0) {
          drawMainHeading('Education');
          for (const edu of cvData.education) {
            my = ensureSpace(my, 16);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(15, 23, 42);
            doc.text(edu.degree || 'Degree', mx, my);
            if (edu.year) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.5);
              doc.setTextColor(100, 116, 139);
              doc.text(edu.year, pageW - 14, my, { align: 'right' });
            }
            my += 4.5;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(71, 85, 105);
            doc.text(
              [edu.institution, edu.result].filter(Boolean).join(' · '),
              mx,
              my
            );
            my += 6;
          }
        }

        if (cvData.references.trim()) {
          drawMainHeading('References');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(51, 65, 85);
          const lines = doc.splitTextToSize(cvData.references, mw);
          doc.text(lines, mx, my);
        }
      } else {
        // Classic Executive OR Govt Bio-Data PDF
        const margin = 16;
        const contentW = pageW - margin * 2;
        let y = 18;

        const textRightMaxW = photoSrc ? contentW - 36 : contentW;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.setTextColor(15, 23, 42);
        doc.text(cvData.fullName || 'Your Name', margin, y);
        y += 6.5;

        if (cvData.jobTitle) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(11);
          doc.setTextColor(ar, ag, ab);
          doc.text(cvData.jobTitle, margin, y);
          y += 6;
        }

        const contactLine = [cvData.phone, cvData.email, cvData.website]
          .filter(Boolean)
          .join('  |  ');
        if (contactLine) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(71, 85, 105);
          const cLines = doc.splitTextToSize(contactLine, textRightMaxW);
          doc.text(cLines, margin, y);
          y += cLines.length * 4.2;
        }
        if (cvData.address) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(71, 85, 105);
          const aLines = doc.splitTextToSize(cvData.address, textRightMaxW);
          doc.text(aLines, margin, y);
          y += aLines.length * 4.2;
        }

        if (photoSrc) {
          try {
            doc.addImage(photoSrc, 'JPEG', pageW - margin - 30, 15, 30, 36.6);
            doc.setDrawColor(203, 213, 225);
            doc.rect(pageW - margin - 30, 15, 30, 36.6);
            y = Math.max(y, 55);
          } catch {
            // ignore image failure
          }
        } else {
          y += 4;
        }

        doc.setDrawColor(ar, ag, ab);
        doc.setLineWidth(0.6);
        doc.line(margin, y, pageW - margin, y);
        y += 7;

        const drawSection = (title: string) => {
          y = ensureSpace(y, 15);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.setTextColor(ar, ag, ab);
          doc.text(title.toUpperCase(), margin, y);
          y += 2;
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.3);
          doc.line(margin, y, pageW - margin, y);
          y += 5.5;
        };

        if (cvData.objective.trim()) {
          drawSection('Career Objective');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(51, 65, 85);
          const lines = doc.splitTextToSize(cvData.objective, contentW);
          doc.text(lines, margin, y);
          y += lines.length * 4.5 + 5;
        }

        if (cvData.experiences.length > 0) {
          drawSection('Work Experience');
          for (const exp of cvData.experiences) {
            y = ensureSpace(y, 20);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(15, 23, 42);
            doc.text(exp.role || 'Position', margin, y);
            if (exp.period) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.5);
              doc.setTextColor(100, 116, 139);
              doc.text(exp.period, pageW - margin, y, { align: 'right' });
            }
            y += 4.5;
            if (exp.company) {
              doc.setFont('helvetica', 'italic');
              doc.setFontSize(9);
              doc.setTextColor(71, 85, 105);
              doc.text(exp.company, margin, y);
              y += 4.5;
            }
            if (exp.details) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(9);
              doc.setTextColor(51, 65, 85);
              const lines = doc.splitTextToSize(exp.details, contentW);
              doc.text(lines, margin, y);
              y += lines.length * 4.3 + 4;
            }
          }
        }

        if (cvData.education.length > 0) {
          drawSection('Academic Qualification');
          for (const edu of cvData.education) {
            y = ensureSpace(y, 14);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(15, 23, 42);
            doc.text(edu.degree || 'Degree', margin, y);
            if (edu.year) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(8.5);
              doc.setTextColor(100, 116, 139);
              doc.text(edu.year, pageW - margin, y, { align: 'right' });
            }
            y += 4.5;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.setTextColor(71, 85, 105);
            doc.text(
              [edu.institution, edu.result].filter(Boolean).join(' · '),
              margin,
              y
            );
            y += 6;
          }
        }

        if (cvData.skills.trim() || cvData.languages.trim()) {
          drawSection('Skills & Languages');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(51, 65, 85);
          if (cvData.skills.trim()) {
            const lines = doc.splitTextToSize(`Skills: ${cvData.skills}`, contentW);
            doc.text(lines, margin, y);
            y += lines.length * 4.5 + 2;
          }
          if (cvData.languages.trim()) {
            const lines = doc.splitTextToSize(`Languages: ${cvData.languages}`, contentW);
            doc.text(lines, margin, y);
            y += lines.length * 4.5 + 3;
          }
        }

        if (cvData.template === 'govt' || cvData.dob || cvData.nationality) {
          drawSection('Personal Details');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(51, 65, 85);
          if (cvData.dob) {
            doc.text(`Date of Birth: ${cvData.dob}`, margin, y);
            y += 4.5;
          }
          if (cvData.nationality) {
            doc.text(`Nationality: ${cvData.nationality}`, margin, y);
            y += 4.5;
          }
          if (cvData.address) {
            const lines = doc.splitTextToSize(`Address: ${cvData.address}`, contentW);
            doc.text(lines, margin, y);
            y += lines.length * 4.5 + 3;
          }
        }

        if (cvData.references.trim()) {
          drawSection('References');
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(51, 65, 85);
          const lines = doc.splitTextToSize(cvData.references, contentW);
          doc.text(lines, margin, y);
          y += lines.length * 4.5 + 6;
        }

        if (cvData.template === 'govt') {
          y = ensureSpace(y, 18);
          y += 6;
          doc.setDrawColor(148, 163, 184);
          doc.line(pageW - margin - 50, y, pageW - margin, y);
          doc.setFontSize(8.5);
          doc.text('Signature', pageW - margin - 25, y + 4, { align: 'center' });
        }
      }

      const fileSlug = (cvData.fullName || 'resume')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      doc.save(`${fileSlug || 'cv'}_a4.pdf`);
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

  const activePhoto = cvData.photoDataUrl || passportPhotoDataUrl;

  return (
    <section className="max-w-[1360px] mx-auto px-6 py-8">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            {lang === 'bn' ? 'প্রফেশনাল সিভি ও বায়োডাটা মেকার' : 'Professional CV & Resume Maker'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'পাসপোর্ট ছবি সহ A4 সাইজের সিভি তৈরি করে সাথে সাথে PDF ডাউনলোড করুন।'
              : 'Build an A4 resume with your passport photo attached and export a vector PDF.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'স্যাম্পল সিভি দিন' : 'Fill Sample CV'}</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'CV PDF ডাউনলোড' : 'Download CV PDF'}</span>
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

      {/* Main Split: Editor + Live A4 Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Editor Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden print:hidden">
          {/* Section tabs */}
          <div className="p-2 border-b border-slate-200 bg-slate-50/70 flex flex-wrap gap-1">
            {(
              [
                { id: 'personal', en: 'Personal', bn: 'ব্যক্তিগত' },
                { id: 'summary', en: 'Summary & Skills', bn: 'দক্ষতা' },
                { id: 'experience', en: 'Experience', bn: 'অভিজ্ঞতা' },
                { id: 'education', en: 'Education', bn: 'শিক্ষা' },
                { id: 'style', en: 'Template', bn: 'টেমপ্লেট' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  section === tab.id
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? tab.bn : tab.en}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-4">
            {section === 'personal' && (
              <>
                {/* Photo Attachment Row */}
                <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
                  <div className="w-16 h-20 rounded-lg border border-slate-300 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                    {activePhoto ? (
                      <img
                        src={activePhoto}
                        alt="CV Portrait"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-400 text-center px-1">
                        No Photo
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {passportPhotoDataUrl && (
                      <button
                        type="button"
                        onClick={handleUsePassportPhoto}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {lang === 'bn'
                            ? 'পাসপোর্ট ছবি ব্যবহার করুন'
                            : 'Use Passport Photo'}
                        </span>
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{lang === 'bn' ? 'ছবি দিন' : 'Upload Photo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'পূর্ণ নাম' : 'Full Name'}
                    </span>
                    <input
                      type="text"
                      value={cvData.fullName}
                      onChange={(e) => updateField('fullName', e.target.value)}
                      placeholder="e.g. Tanvir Ahmed"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'পদবী / টার্গেট রোল' : 'Job Title / Target Role'}
                    </span>
                    <input
                      type="text"
                      value={cvData.jobTitle}
                      onChange={(e) => updateField('jobTitle', e.target.value)}
                      placeholder="e.g. Operations Executive"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone'}
                    </span>
                    <input
                      type="text"
                      value={cvData.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="+880 17..."
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'ইমেইল' : 'Email'}
                    </span>
                    <input
                      type="email"
                      value={cvData.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="name@example.com"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'ঠিকানা' : 'Address'}
                    </span>
                    <input
                      type="text"
                      value={cvData.address}
                      onChange={(e) => updateField('address', e.target.value)}
                      placeholder="Dhaka, Bangladesh"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'জন্ম তারিখ' : 'Date of Birth'}
                    </span>
                    <input
                      type="text"
                      value={cvData.dob}
                      onChange={(e) => updateField('dob', e.target.value)}
                      placeholder="14 May 1997"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'জাতীয়তা' : 'Nationality'}
                    </span>
                    <input
                      type="text"
                      value={cvData.nationality}
                      onChange={(e) => updateField('nationality', e.target.value)}
                      placeholder="Bangladeshi"
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'লিংকডইন / ওয়েবসাইট' : 'LinkedIn / Portfolio'}
                    </span>
                    <input
                      type="text"
                      value={cvData.website}
                      onChange={(e) => updateField('website', e.target.value)}
                      placeholder="linkedin.com/in/..."
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                </div>
              </>
            )}

            {section === 'summary' && (
              <div className="space-y-4">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'ক্যারিয়ার অবজেক্টিভ' : 'Career Objective / Summary'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="AI writing tone"
                        value={aiTone}
                        onChange={(e) => setAiTone(e.target.value as CvAiTone)}
                        className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded-md text-slate-700"
                      >
                        <option value="corporate">Corporate</option>
                        <option value="govt">Govt / BCS</option>
                        <option value="fresher">Fresher</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateField('objective', generateFreeAiSummary(cvData, aiTone))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'ফ্রি AI দিয়ে লিখুন' : 'Write with Free AI'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={cvData.objective}
                    onChange={(e) => updateField('objective', e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'পদবী লিখে "ফ্রি AI দিয়ে লিখুন" চাপুন অথবা নিজের মতো লিখুন...'
                        : 'Enter your job title and click Write with Free AI, or type here...'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">
                      {lang === 'bn'
                        ? 'দক্ষতাসমূহ (কমা দিয়ে আলাদা করুন)'
                        : 'Skills (comma separated)'}
                    </span>
                    <textarea
                      rows={3}
                      value={cvData.skills}
                      onChange={(e) => updateField('skills', e.target.value)}
                      className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </label>
                  <div className="mt-2">
                    <span className="text-[11px] text-slate-500 block mb-1.5">
                      {lang === 'bn'
                        ? 'ফ্রি AI দক্ষতার সাজেশন (ক্লিক করে যোগ করুন):'
                        : 'Free AI skill suggestions (click to add):'}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {suggestFreeAiSkills(cvData.jobTitle).map((sk) => {
                        const already = cvData.skills
                          .toLowerCase()
                          .includes(sk.toLowerCase());
                        return (
                          <button
                            key={sk}
                            type="button"
                            disabled={already}
                            onClick={() => {
                              const current = cvData.skills.trim();
                              updateField(
                                'skills',
                                current ? `${current}, ${sk}` : sk
                              );
                            }}
                            className={`px-2 py-1 text-[11px] rounded-md border transition-colors ${
                              already
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-default'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-blue-600 hover:text-blue-700 cursor-pointer'
                            }`}
                          >
                            + {sk}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn' ? 'ভাষা জ্ঞান' : 'Languages'}
                  </span>
                  <input
                    type="text"
                    value={cvData.languages}
                    onChange={(e) => updateField('languages', e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn' ? 'রেফারেন্স' : 'References'}
                  </span>
                  <input
                    type="text"
                    value={cvData.references}
                    onChange={(e) => updateField('references', e.target.value)}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </label>
              </div>
            )}

            {section === 'experience' && (
              <div className="space-y-4">
                {cvData.experiences.map((exp, idx) => (
                  <div
                    key={exp.id}
                    className="p-3.5 border border-slate-200 rounded-xl space-y-2.5 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        {lang === 'bn' ? `অভিজ্ঞতা #${idx + 1}` : `Experience #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            'experiences',
                            cvData.experiences.filter((x) => x.id !== exp.id)
                          )
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Remove experience"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Role / Designation"
                      value={exp.role}
                      onChange={(e) =>
                        updateField(
                          'experiences',
                          cvData.experiences.map((x) =>
                            x.id === exp.id ? { ...x, role: e.target.value } : x
                          )
                        )
                      }
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Company"
                        value={exp.company}
                        onChange={(e) =>
                          updateField(
                            'experiences',
                            cvData.experiences.map((x) =>
                              x.id === exp.id ? { ...x, company: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="2022 – Present"
                        value={exp.period}
                        onChange={(e) =>
                          updateField(
                            'experiences',
                            cvData.experiences.map((x) =>
                              x.id === exp.id ? { ...x, period: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-slate-500">
                          {lang === 'bn' ? 'কাজের বিবরণ' : 'Responsibilities'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'experiences',
                              cvData.experiences.map((x) =>
                                x.id === exp.id
                                  ? {
                                      ...x,
                                      details: polishFreeAiExperienceDetails(
                                        x.role,
                                        x.company,
                                        x.details
                                      ),
                                    }
                                  : x
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {lang === 'bn' ? 'ফ্রি AI দিয়ে সাজান' : 'Polish with Free AI'}
                          </span>
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        placeholder="Key responsibilities & results..."
                        value={exp.details}
                        onChange={(e) =>
                          updateField(
                            'experiences',
                            cvData.experiences.map((x) =>
                              x.id === exp.id ? { ...x, details: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    updateField('experiences', [
                      ...cvData.experiences,
                      {
                        id: `exp-${Date.now()}`,
                        role: '',
                        company: '',
                        period: '',
                        details: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'অভিজ্ঞতা যোগ করুন' : 'Add Experience'}</span>
                </button>
              </div>
            )}

            {section === 'education' && (
              <div className="space-y-4">
                {cvData.education.map((edu, idx) => (
                  <div
                    key={edu.id}
                    className="p-3.5 border border-slate-200 rounded-xl space-y-2.5 bg-slate-50/50"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">
                        {lang === 'bn' ? `শিক্ষাগত যোগ্যতা #${idx + 1}` : `Education #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            'education',
                            cvData.education.filter((x) => x.id !== edu.id)
                          )
                        }
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Remove education"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Degree (e.g. B.Sc in CSE / HSC)"
                      value={edu.degree}
                      onChange={(e) =>
                        updateField(
                          'education',
                          cvData.education.map((x) =>
                            x.id === edu.id ? { ...x, degree: e.target.value } : x
                          )
                        )
                      }
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="University / College / Board"
                      value={edu.institution}
                      onChange={(e) =>
                        updateField(
                          'education',
                          cvData.education.map((x) =>
                            x.id === edu.id ? { ...x, institution: e.target.value } : x
                          )
                        )
                      }
                      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Passing Year"
                        value={edu.year}
                        onChange={(e) =>
                          updateField(
                            'education',
                            cvData.education.map((x) =>
                              x.id === edu.id ? { ...x, year: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="GPA / CGPA"
                        value={edu.result}
                        onChange={(e) =>
                          updateField(
                            'education',
                            cvData.education.map((x) =>
                              x.id === edu.id ? { ...x, result: e.target.value } : x
                            )
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    updateField('education', [
                      ...cvData.education,
                      {
                        id: `edu-${Date.now()}`,
                        degree: '',
                        institution: '',
                        year: '',
                        result: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'শিক্ষা যোগ করুন' : 'Add Education'}</span>
                </button>
              </div>
            )}

            {section === 'style' && (
              <div className="space-y-4">
                <div>
                  <span className="text-xs font-medium text-slate-700 block mb-2">
                    {lang === 'bn' ? 'সিভি টেমপ্লেট' : 'CV Layout Template'}
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'classic', en: 'Classic', bn: 'ক্লাসিক' },
                        { id: 'modern', en: 'Modern Split', bn: 'মডার্ন' },
                        { id: 'govt', en: 'Job / Bio-Data', bn: 'বায়ো-ডাটা' },
                      ] as Array<{ id: CvTemplateId; en: string; bn: string }>
                    ).map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => updateField('template', tpl.id)}
                        className={`py-2 px-3 text-xs font-medium rounded-lg border cursor-pointer ${
                          cvData.template === tpl.id
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {lang === 'bn' ? tpl.bn : tpl.en}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs font-medium text-slate-700 block mb-2">
                    {lang === 'bn' ? 'অ্যাকসেন্ট রঙ' : 'Accent Color'}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {['#1E3A8A', '#0F172A', '#0F766E', '#1D4ED8', '#7C2D12'].map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => updateField('accentColor', col)}
                        className={`w-8 h-8 rounded-lg border cursor-pointer ${
                          cvData.accentColor === col
                            ? 'ring-2 ring-blue-700 ring-offset-1 border-white'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: col }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Live A4 Preview */}
        <div className="lg:col-span-7 flex justify-center bg-[#E2E8F0]/70 border border-slate-200 rounded-2xl p-4 sm:p-8 overflow-x-auto">
          <div
            id="print-sheet-target"
            className="w-full max-w-[680px] min-h-[900px] bg-white shadow-lg border border-slate-300 text-slate-900 overflow-hidden"
          >
            {cvData.template === 'modern' ? (
              <div className="grid grid-cols-12 min-h-[900px]">
                {/* Modern Sidebar */}
                <div className="col-span-4 bg-slate-50 border-r border-slate-200 p-6 flex flex-col gap-5">
                  <div
                    className="h-1.5 -mx-6 -mt-6 mb-1"
                    style={{ backgroundColor: cvData.accentColor }}
                  />
                  {activePhoto && (
                    <div className="w-28 aspect-[45/55] mx-auto border border-slate-300 bg-white overflow-hidden">
                      <img
                        src={activePhoto}
                        alt="Portrait"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div>
                    <h3
                      className="text-[11px] font-bold uppercase tracking-wider pb-1 border-b border-slate-300"
                      style={{ color: cvData.accentColor }}
                    >
                      Contact
                    </h3>
                    <div className="mt-2 space-y-1 text-xs text-slate-700 break-words">
                      {cvData.phone && <p>{cvData.phone}</p>}
                      {cvData.email && <p>{cvData.email}</p>}
                      {cvData.address && <p>{cvData.address}</p>}
                      {cvData.website && <p>{cvData.website}</p>}
                    </div>
                  </div>

                  {(cvData.dob || cvData.nationality) && (
                    <div>
                      <h3
                        className="text-[11px] font-bold uppercase tracking-wider pb-1 border-b border-slate-300"
                        style={{ color: cvData.accentColor }}
                      >
                        Personal
                      </h3>
                      <div className="mt-2 space-y-1 text-xs text-slate-700">
                        {cvData.dob && <p>DOB: {cvData.dob}</p>}
                        {cvData.nationality && <p>Nationality: {cvData.nationality}</p>}
                      </div>
                    </div>
                  )}

                  {cvData.skills.trim() && (
                    <div>
                      <h3
                        className="text-[11px] font-bold uppercase tracking-wider pb-1 border-b border-slate-300"
                        style={{ color: cvData.accentColor }}
                      >
                        Skills
                      </h3>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700 list-disc pl-4">
                        {cvData.skills
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .map((sk, idx) => (
                            <li key={idx}>{sk}</li>
                          ))}
                      </ul>
                    </div>
                  )}

                  {cvData.languages.trim() && (
                    <div>
                      <h3
                        className="text-[11px] font-bold uppercase tracking-wider pb-1 border-b border-slate-300"
                        style={{ color: cvData.accentColor }}
                      >
                        Languages
                      </h3>
                      <p className="mt-2 text-xs text-slate-700">{cvData.languages}</p>
                    </div>
                  )}
                </div>

                {/* Modern Main Content */}
                <div className="col-span-8 p-7 space-y-5">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-slate-900">
                      {cvData.fullName || 'Your Name'}
                    </h2>
                    {cvData.jobTitle && (
                      <p
                        className="text-sm font-medium mt-0.5"
                        style={{ color: cvData.accentColor }}
                      >
                        {cvData.jobTitle}
                      </p>
                    )}
                  </div>

                  {cvData.objective && (
                    <div>
                      <h3
                        className="text-xs font-bold uppercase tracking-wider pb-1 border-b"
                        style={{
                          color: cvData.accentColor,
                          borderColor: cvData.accentColor,
                        }}
                      >
                        Profile
                      </h3>
                      <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                        {cvData.objective}
                      </p>
                    </div>
                  )}

                  {cvData.experiences.length > 0 && (
                    <div>
                      <h3
                        className="text-xs font-bold uppercase tracking-wider pb-1 border-b"
                        style={{
                          color: cvData.accentColor,
                          borderColor: cvData.accentColor,
                        }}
                      >
                        Experience
                      </h3>
                      <div className="mt-3 space-y-3.5">
                        {cvData.experiences.map((exp) => (
                          <div key={exp.id}>
                            <div className="flex justify-between items-baseline gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                {exp.role}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                                {exp.period}
                              </span>
                            </div>
                            {exp.company && (
                              <p className="text-xs italic text-slate-600">{exp.company}</p>
                            )}
                            {exp.details && (
                              <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                                {exp.details}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {cvData.education.length > 0 && (
                    <div>
                      <h3
                        className="text-xs font-bold uppercase tracking-wider pb-1 border-b"
                        style={{
                          color: cvData.accentColor,
                          borderColor: cvData.accentColor,
                        }}
                      >
                        Education
                      </h3>
                      <div className="mt-3 space-y-2.5">
                        {cvData.education.map((edu) => (
                          <div key={edu.id}>
                            <div className="flex justify-between items-baseline gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                {edu.degree}
                              </span>
                              <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                                {edu.year}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600">
                              {[edu.institution, edu.result].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {cvData.references && (
                    <div>
                      <h3
                        className="text-xs font-bold uppercase tracking-wider pb-1 border-b"
                        style={{
                          color: cvData.accentColor,
                          borderColor: cvData.accentColor,
                        }}
                      >
                        References
                      </h3>
                      <p className="mt-2 text-xs text-slate-700">{cvData.references}</p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Classic Executive OR Bio-Data */
              <div className="p-8 space-y-5">
                <div
                  className="flex items-start justify-between gap-6 pb-4 border-b-2"
                  style={{ borderColor: cvData.accentColor }}
                >
                  <div className="min-w-0">
                    <h2 className="font-display text-2xl font-bold text-slate-900">
                      {cvData.fullName || 'Your Name'}
                    </h2>
                    {cvData.jobTitle && (
                      <p
                        className="text-sm font-medium mt-0.5"
                        style={{ color: cvData.accentColor }}
                      >
                        {cvData.jobTitle}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-slate-600">
                      {[cvData.phone, cvData.email, cvData.website]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {cvData.address && (
                      <p className="mt-0.5 text-xs text-slate-600">{cvData.address}</p>
                    )}
                  </div>

                  {activePhoto && (
                    <div className="w-24 aspect-[45/55] border border-slate-300 shrink-0 overflow-hidden bg-slate-50">
                      <img
                        src={activePhoto}
                        alt="CV Passport Photo"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                {cvData.objective && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      Career Objective
                    </h3>
                    <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                      {cvData.objective}
                    </p>
                  </div>
                )}

                {cvData.experiences.length > 0 && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      Work Experience
                    </h3>
                    <div className="mt-3 space-y-3.5">
                      {cvData.experiences.map((exp) => (
                        <div key={exp.id}>
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {exp.role}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                              {exp.period}
                            </span>
                          </div>
                          {exp.company && (
                            <p className="text-xs italic text-slate-600">{exp.company}</p>
                          )}
                          {exp.details && (
                            <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                              {exp.details}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cvData.education.length > 0 && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      Academic Qualification
                    </h3>
                    <div className="mt-3 space-y-2.5">
                      {cvData.education.map((edu) => (
                        <div key={edu.id}>
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              {edu.degree}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                              {edu.year}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {[edu.institution, edu.result].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(cvData.skills || cvData.languages) && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      Skills &amp; Languages
                    </h3>
                    <div className="mt-2 space-y-1 text-xs text-slate-700">
                      {cvData.skills && (
                        <p>
                          <span className="font-semibold">Skills:</span> {cvData.skills}
                        </p>
                      )}
                      {cvData.languages && (
                        <p>
                          <span className="font-semibold">Languages:</span>{' '}
                          {cvData.languages}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {(cvData.template === 'govt' || cvData.dob || cvData.nationality) && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      Personal Details
                    </h3>
                    <div className="mt-2 grid grid-cols-2 gap-y-1 text-xs text-slate-700">
                      {cvData.dob && <p>Date of Birth: {cvData.dob}</p>}
                      {cvData.nationality && <p>Nationality: {cvData.nationality}</p>}
                      {cvData.address && (
                        <p className="col-span-2">Address: {cvData.address}</p>
                      )}
                    </div>
                  </div>
                )}

                {cvData.references && (
                  <div>
                    <h3
                      className="text-xs font-bold uppercase tracking-wider pb-1 border-b border-slate-200"
                      style={{ color: cvData.accentColor }}
                    >
                      References
                    </h3>
                    <p className="mt-2 text-xs text-slate-700">{cvData.references}</p>
                  </div>
                )}

                {cvData.template === 'govt' && (
                  <div className="pt-8 flex justify-end">
                    <div className="w-36 border-t border-slate-400 text-center pt-1 text-[11px] text-slate-600">
                      Signature
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
