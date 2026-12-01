import React, { useState } from 'react';
import { Camera, Upload, User, Check, ArrowRight } from 'lucide-react';
import {
  BG_SWATCHES,
  COPY_TEXT,
  PASSPORT_PRESETS,
  SAMPLE_PORTRAITS,
} from '../data/presets';
import { Language } from '../types/passport';

interface UploadIntakeProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  uploadMode: 'auto' | 'ready';
  onUploadModeChange: (mode: 'auto' | 'ready') => void;
  selectedPresetId: string;
  onSelectPreset: (presetId: string) => void;
  selectedBgColor: string;
  onSelectBgColor: (color: string) => void;
  onFileSelected: (file: File, modeOverride?: 'auto' | 'ready') => void;
  onSampleSelected: (src: string, label: string) => void;
  onOpenCamera: () => void;
  onTriggerUpload: (modeOverride?: 'auto' | 'ready') => void;
  onSelectPresetAndUpload: (presetId: string) => void;
}

export const UploadIntake: React.FC<UploadIntakeProps> = ({
  lang,
  onToggleLang,
  uploadMode,
  onUploadModeChange,
  selectedPresetId,
  onSelectPreset,
  selectedBgColor,
  onSelectBgColor,
  onFileSelected,
  onSampleSelected,
  onOpenCamera,
  onTriggerUpload,
  onSelectPresetAndUpload,
}) => {
  const t = COPY_TEXT[lang];
  const [isDragging, setIsDragging] = useState(false);
  const [failedImgs, setFailedImgs] = useState<Record<string, boolean>>({});

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onFileSelected(file, uploadMode);
    }
  };

  return (
    <section id="studio-workspace" className="max-w-[1360px] mx-auto px-6 pt-8 pb-12">
      {/* Workspace language switcher row */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <p className="text-xs font-medium text-slate-500">
          {lang === 'bn'
            ? 'ফ্রি অন-ডিভাইস AI · অটো ব্যাকগ্রাউন্ড রিমুভ · রেডি ছবি শিট প্রিন্ট · কোনো API কী নেই'
            : 'Free on-device AI · Automatic background removal · Ready photo sheet print · No API key'}
        </p>
        <div
          role="group"
          aria-label="Language switcher"
          className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => onToggleLang('en')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === 'en'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onToggleLang('bn')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lang === 'bn'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            বাংলা
          </button>
        </div>
      </div>

      {/* Balanced 2-Column Hero Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Column: Title + Mode Switch + Pre-options + Dropzone + Samples */}
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-7 sm:p-9">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
              {t.heroTitle}
            </h1>
            <p className="mt-3 text-base text-slate-600 leading-relaxed max-w-2xl">
              {t.heroLead}
            </p>

            {/* Upload Mode Selector: Auto AI Passport vs Ready Photo */}
            <div className="mt-6 inline-flex p-1 bg-slate-100 border border-slate-200 rounded-xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onUploadModeChange('auto')}
                className={`flex-1 sm:flex-initial px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  uploadMode === 'auto'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn'
                  ? 'অটো AI পাসপোর্ট (BG রিমুভ ও ক্রপ)'
                  : 'Auto AI Passport (BG Remove & Crop)'}
              </button>
              <button
                type="button"
                onClick={() => onUploadModeChange('ready')}
                className={`flex-1 sm:flex-initial px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  uploadMode === 'ready'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn'
                  ? 'রেডি ছবি আপলোড (সরাসরি শিট / KB)'
                  : 'Ready Photo Upload (Direct Print / KB)'}
              </button>
            </div>

            {/* Quick Pre-Upload Size & Background Bar */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">
                  {lang === 'bn' ? 'পাসপোর্ট মাপ' : 'Passport Size'}
                </span>
                <select
                  value={selectedPresetId}
                  onChange={(e) => onSelectPreset(e.target.value)}
                  className="mt-1.5 w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                >
                  {PASSPORT_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {lang === 'bn' ? p.nameBn : p.name} ({p.widthMm}×{p.heightMm} mm)
                    </option>
                  ))}
                </select>
              </label>

              {uploadMode === 'auto' ? (
                <div>
                  <span className="text-xs font-medium text-slate-700 block">
                    {lang === 'bn' ? 'অটো ব্যাকগ্রাউন্ড রঙ' : 'Auto Background Color'}
                  </span>
                  <div className="mt-1.5 flex items-center gap-2">
                    {BG_SWATCHES.slice(0, 5).map((sw) => {
                      const active =
                        selectedBgColor.toUpperCase() === sw.color.toUpperCase();
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          title={lang === 'bn' ? sw.labelBn : sw.label}
                          aria-label={lang === 'bn' ? sw.labelBn : sw.label}
                          onClick={() => onSelectBgColor(sw.color)}
                          className={`w-8 h-8 rounded-lg border transition-transform cursor-pointer ${
                            active
                              ? 'ring-2 ring-blue-700 ring-offset-1 border-slate-400 scale-105'
                              : 'border-slate-300 hover:scale-105'
                          }`}
                          style={{ backgroundColor: sw.color }}
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-center">
                  <span className="text-xs font-medium text-slate-700">
                    {lang === 'bn' ? 'রেডি ফটো সেটিংস' : 'Ready Photo Preservation'}
                  </span>
                  <p className="mt-1 text-[11px] text-slate-500 leading-snug">
                    {lang === 'bn'
                      ? 'আপনার ছবির আসল ব্যাকগ্রাউন্ড ও ক্রপ অটুট থাকবে — সরাসরি ৪×৬ প্রিন্ট শিট ও KB সাইজে যাবে।'
                      : 'Original studio background & framing stay untouched — opens print sheet & KB resize.'}
                  </p>
                </div>
              )}
            </div>

            {/* Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`mt-5 border-2 border-dashed rounded-xl p-7 text-center transition-colors ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70'
                  : 'border-slate-300 bg-slate-50/60 hover:border-blue-500 hover:bg-slate-50'
              }`}
            >
              <div className="mx-auto w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 mb-3">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="font-display text-base font-semibold text-slate-900">
                {uploadMode === 'ready'
                  ? lang === 'bn'
                    ? 'আপনার তৈরি করা পাসপোর্ট ছবি এখানে ড্রপ করুন'
                    : 'Drop your ready passport photo here'
                  : t.dropTitle}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {uploadMode === 'ready'
                  ? lang === 'bn'
                    ? 'ব্যাকগ্রাউন্ড বা ক্রপ পরিবর্তন না করেই ৪×৬ / A4 প্রিন্ট শিট ও ৩০০×৩০০ KB ফাইল বানান'
                    : 'Keeps existing background & crop — instant 4×6 / A4 print sheets, PDF, or KB compression'
                  : t.dropHint}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {uploadMode === 'auto' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onTriggerUpload('auto')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {lang === 'bn'
                          ? 'ছবি আপলোড (Free AI অটো)'
                          : 'Upload & Free AI Generate'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerUpload('ready')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {lang === 'bn'
                          ? 'রেডি ছবি আপলোড (ক্রপ ছাড়া)'
                          : 'Upload Ready Photo'}
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onTriggerUpload('ready')}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {lang === 'bn'
                          ? 'রেডি ছবি সিলেক্ট করুন'
                          : 'Browse Ready Photo'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerUpload('auto')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {lang === 'bn' ? 'অটো AI ক্রপ আপলোড' : 'Upload with Auto AI'}
                      </span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onOpenCamera}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>{t.takePhoto}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Sample Portrait Quick-Test Strip */}
          <div className="mt-6 pt-5 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-3">{t.trySample}</p>
            <div className="grid grid-cols-3 gap-3">
              {SAMPLE_PORTRAITS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onSampleSelected(sample.src, sample.label)}
                  className="group flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/30 text-left transition-all cursor-pointer"
                >
                  <div className="w-11 h-14 rounded-lg overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                    {!failedImgs[sample.id] ? (
                      <img
                        src={sample.src}
                        alt={sample.label}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImgs((prev) => ({ ...prev, [sample.id]: true }))
                        }
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <User className="w-5 h-5 text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate group-hover:text-blue-700">
                      {lang === 'bn' ? sample.labelBn : sample.label}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {sample.caption}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Live Studio Output Specification Card */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 pb-4 border-b border-slate-200">
              <span className="font-medium text-slate-900">
                {lang === 'bn' ? 'অটো AI আউটপুট' : 'Automatic AI Output'}
              </span>
              <span className="font-mono tabular-nums">45 × 55 mm · 300 DPI</span>
            </div>

            {/* Visual Studio Spec Diagram */}
            <div className="mt-6 grid grid-cols-2 gap-4 items-center">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
                <div
                  className="relative w-full max-w-[146px] aspect-[45/55] border border-slate-300 rounded overflow-hidden shadow-xs"
                  style={{ backgroundColor: selectedBgColor }}
                >
                  {!failedImgs['man'] ? (
                    <img
                      src={SAMPLE_PORTRAITS[0].src}
                      alt="Biometric crop preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-[50%_20%] scale-125"
                    />
                  ) : (
                    <div className="w-full h-full bg-slate-200" />
                  )}
                  <svg
                    viewBox="0 0 100 122"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                  >
                    <line
                      x1="0"
                      y1="10"
                      x2="100"
                      y2="10"
                      stroke="#1D4ED8"
                      strokeWidth="0.8"
                      strokeDasharray="3 2"
                    />
                    <line
                      x1="0"
                      y1="52"
                      x2="100"
                      y2="52"
                      stroke="#1D4ED8"
                      strokeWidth="0.8"
                      strokeDasharray="3 2"
                    />
                    <line
                      x1="0"
                      y1="98"
                      x2="100"
                      y2="98"
                      stroke="#1D4ED8"
                      strokeWidth="0.8"
                      strokeDasharray="3 2"
                    />
                    <ellipse
                      cx="50"
                      cy="54"
                      rx="26"
                      ry="34"
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth="0.8"
                      strokeDasharray="3 2"
                    />
                  </svg>
                </div>
                <span className="mt-2.5 text-[11px] font-mono tabular-nums text-slate-600">
                  531 × 650 px
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
                <div className="w-full aspect-[6/4] bg-white border border-slate-300 rounded p-2 grid grid-cols-3 grid-rows-2 gap-1.5 shadow-xs">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="border border-slate-200 overflow-hidden"
                      style={{ backgroundColor: selectedBgColor }}
                    >
                      {!failedImgs['man'] && (
                        <img
                          src={SAMPLE_PORTRAITS[0].src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-[50%_20%] scale-125"
                        />
                      )}
                    </div>
                  ))}
                </div>
                <span className="mt-2.5 text-[11px] font-mono tabular-nums text-slate-600">
                  4 × 6 in · 6 Copies
                </span>
              </div>
            </div>
          </div>

          <ul className="mt-6 pt-5 border-t border-slate-200 space-y-2.5 text-sm text-slate-700">
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'bn'
                  ? 'অন-ডিভাইস AI দিয়ে ব্যাকগ্রাউন্ড সম্পূর্ণ অটো রিমুভ হয়'
                  : 'Removes room or outdoor backgrounds automatically with on-device AI'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'bn'
                  ? 'মুখ ও চোখ অটো শনাক্ত করে সঠিক পাসপোর্ট মাপে ক্রপ করে'
                  : 'Detects face & eye line and straightens head to exact passport sizing'}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {lang === 'bn'
                  ? 'তৈরি ছবি দিয়ে সাথে সাথে ৪×৬ শিট ও CV PDF বানানো যায়'
                  : 'Exports 300 DPI single photos, 4×6 print sheets, and attaches to CV Maker'}
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Full-width 4-Column Quick Preset Strip below Hero Split */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {PASSPORT_PRESETS.slice(0, 4).map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelectPresetAndUpload(preset.id)}
            className="group bg-white border border-slate-200 hover:border-blue-600 rounded-xl p-4 text-left transition-all cursor-pointer flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">
                  {preset.country}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-1 font-display text-sm font-semibold text-slate-900">
                {lang === 'bn' ? preset.nameBn : preset.name}
              </p>
            </div>
            <p className="mt-2 text-xs font-mono tabular-nums text-slate-500">
              {preset.widthMm} × {preset.heightMm} mm · {preset.dpi} DPI
            </p>
          </button>
        ))}
      </div>
    </section>
  );
};
