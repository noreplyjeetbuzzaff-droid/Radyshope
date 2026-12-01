import React from 'react';
import { Download, Upload } from 'lucide-react';
import { Language } from '../types/passport';
import { AppTool } from '../types/tools';

interface HeaderProps {
  lang: Language;
  activeTool: AppTool;
  onSelectTool: (tool: AppTool) => void;
  onPrimaryAction: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  lang,
  activeTool,
  onSelectTool,
  onPrimaryAction,
}) => {
  const navItems: Array<{ id: AppTool; en: string; bn: string }> = [
    { id: 'passport', en: 'Passport Photo', bn: 'পাসপোর্ট ছবি' },
    { id: 'cv', en: 'CV Maker', bn: 'সিভি মেকার' },
    { id: 'nid', en: 'NID PDF Maker', bn: 'এনআইডি পিডিএফ' },
    { id: 'invoice', en: 'Invoice Maker', bn: 'ইনভয়েস মেকার' },
  ];

  const ctaLabel =
    activeTool === 'passport'
      ? lang === 'bn'
        ? 'ছবি আপলোড'
        : 'Upload Photo'
      : lang === 'bn'
      ? 'PDF ডাউনলোড'
      : 'Download PDF';

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 print:hidden">
      <div className="max-w-[1360px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onSelectTool('passport');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-700 rounded"
        >
          PassportStudio
        </a>

        {/* Zone 2: Clean single-line tool links */}
        <nav className="flex items-center gap-5 sm:gap-7 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeTool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTool(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? 'text-blue-700 border-blue-700 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? item.bn : item.en}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden sm:flex items-center shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 active:scale-[0.99] rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {activeTool === 'passport' ? (
              <Upload className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{ctaLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
