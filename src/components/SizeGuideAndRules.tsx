import React from 'react';
import { Check } from 'lucide-react';
import { PASSPORT_PRESETS } from '../data/presets';
import { getPresetPixelSize } from '../utils/autoPortraitEngine';
import { Language } from '../types/passport';

interface SizeGuideAndRulesProps {
  lang: Language;
  selectedPresetId: string;
  onSelectPreset: (presetId: string) => void;
}

export const SizeGuideAndRules: React.FC<SizeGuideAndRulesProps> = ({
  lang,
  selectedPresetId,
  onSelectPreset,
}) => {
  return (
    <div className="max-w-[1360px] mx-auto px-6 pb-16 space-y-12 print:hidden">
      {/* Official Size Guide Table */}
      <section id="size-guide" className="pt-8 border-t border-slate-200">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {lang === 'bn'
                ? 'অফিসিয়াল পাসপোর্ট ও আইডি মাপের তালিকা'
                : 'Official Passport & ID Size Specifications'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {lang === 'bn'
                ? 'যেকোনো মাপে ক্লিক করলে সরাসরি আপনার ছবিটি সেই অনুযায়ী সেট হবে।'
                : 'Select any specification below to apply its exact biometric dimensions.'}
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">
                    {lang === 'bn' ? 'ফরম্যাট' : 'Document Format'}
                  </th>
                  <th className="py-3 px-4">
                    {lang === 'bn' ? 'দেশ / ব্যবহার' : 'Region / Use'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {lang === 'bn' ? 'মাপ (মিমি)' : 'Size (mm)'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {lang === 'bn' ? 'পিক্সেল (৩০০ DPI)' : 'Pixels (300 DPI)'}
                  </th>
                  <th className="py-3 px-4 text-right">
                    {lang === 'bn' ? 'অ্যাকশন' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {PASSPORT_PRESETS.map((preset) => {
                  const dims = getPresetPixelSize(preset);
                  const active = preset.id === selectedPresetId;
                  return (
                    <tr
                      key={preset.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        active ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {lang === 'bn' ? preset.nameBn : preset.name}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{preset.country}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {preset.widthMm} × {preset.heightMm}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {dims.width} × {dims.height}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPreset(preset.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-blue-600 hover:text-blue-700'
                          }`}
                        >
                          {active
                            ? lang === 'bn'
                              ? 'সিলেক্টেড'
                              : 'Selected'
                            : lang === 'bn'
                            ? 'ব্যবহার করুন'
                            : 'Apply'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Biometric Photo Rules */}
      <section id="photo-rules" className="pt-8 border-t border-slate-200">
        <h2 className="font-display text-xl font-bold text-slate-900 mb-5">
          {lang === 'bn'
            ? 'সঠিক পাসপোর্ট ছবির প্রয়োজনীয় নিয়ম'
            : 'Biometric Photo Guidelines'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '০১. মুখ ও চোখের অবস্থান' : '01. Framing & Eye Level'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'সরাসরি ক্যামেরার দিকে তাকিয়ে ছবি তুলুন। দুই চোখ খোলা রাখুন এবং চুল যেন মুখ বা ভ্রু ঢেকে না রাখে।'
                : 'Look directly into the camera with both eyes clearly open, neutral expression, and hair away from your forehead and eyes.'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '০২. সমান আলো ও পরিষ্কার ব্যাকগ্রাউন্ড' : '02. Lighting & Backdrop'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'মুখের ওপর যেন গাঢ় ছায়া না পড়ে। পাসপোর্টের জন্য সাদা বা অফ-হোয়াইট এবং চাকরির ফর্মের জন্য হালকা নীল ব্যাকগ্রাউন্ড বেছে নিন।'
                : 'Ensure even front lighting without harsh face shadows. Use pure white for official passports or soft sky blue where permitted.'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? '০৩. প্রিন্ট ও অনলাইন আপলোড' : '03. Print & Portal Export'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'ফটো স্টুডিওতে প্রিন্ট করার জন্য ৪×৬ শিট ডাউনলোড করুন, অথবা সরকারি/চাকরির পোর্টালের জন্য ১০০ কেবির কম JPG ব্যবহার করুন।'
                : 'Download a 300 DPI 4×6 in sheet for instant lab printing, or export a compressed JPG under 100 KB for online portal uploads.'}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-6 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
            <span>
              {lang === 'bn'
                ? '১০০% ব্রাউজারে প্রসেস হয় — আপনার ছবি কোথাও আপলোড হয় না'
                : '100% client-side processing — photos never leave your device'}
            </span>
          </span>
        </div>
      </section>
    </div>
  );
};
