import { CvData } from '../types/tools';

export type CvAiTone = 'corporate' | 'govt' | 'fresher';

function detectDomain(roleText: string): string {
  const s = roleText.toLowerCase();
  if (/(software|developer|engineer|programmer|frontend|backend|fullstack|web|react|it|data|analyst|qa)/.test(s)) {
    return 'tech';
  }
  if (/(account|finance|audit|bank|tax|vat|bookkeep|cashier)/.test(s)) {
    return 'finance';
  }
  if (/(sales|marketing|business development|brand|digital|seo|merchandis)/.test(s)) {
    return 'sales';
  }
  if (/(teacher|lecturer|educat|instructor|tutor|professor)/.test(s)) {
    return 'education';
  }
  if (/(nurse|doctor|pharmac|medical|health|lab)/.test(s)) {
    return 'healthcare';
  }
  if (/(admin|hr|human resource|operations|executive|officer|coordinator|manager|office|clerk|assistant)/.test(s)) {
    return 'operations';
  }
  return 'general';
}

export function generateFreeAiSummary(cv: CvData, tone: CvAiTone): string {
  const role = cv.jobTitle.trim() || 'dedicated professional';
  const latestDegree = cv.education[0]?.degree?.trim();
  const latestInst = cv.education[0]?.institution?.trim();
  const expCount = cv.experiences.filter((e) => e.role.trim() || e.company.trim()).length;
  const skillPreview = cv.skills
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');

  if (tone === 'govt') {
    const eduClause = latestDegree
      ? `${latestDegree}${latestInst ? ` graduate from ${latestInst}` : ' holder'}`
      : 'qualified candidate';
    return `Disciplined and results-driven ${eduClause} seeking an appointment as ${role}. Committed to upholding public service integrity, accurate administrative documentation, policy compliance, and timely execution of institutional responsibilities.${
      skillPreview ? ` Core strengths include ${skillPreview}.` : ''
    }`;
  }

  if (tone === 'fresher') {
    const eduClause = latestDegree
      ? `Motivated ${latestDegree} graduate${latestInst ? ` from ${latestInst}` : ''}`
      : 'Motivated and fast-learning candidate';
    return `${eduClause} aspiring to begin a high-impact career as a ${role}. Brings strong analytical habits, adaptability, and hands-on readiness${
      skillPreview ? ` in ${skillPreview}` : ''
    } to support team goals and deliver reliable results from day one.`;
  }

  // Corporate / Private tone
  const expClause =
    expCount > 0
      ? `with practical experience across ${expCount > 1 ? 'multiple progressive roles' : 'operational workflows'}`
      : 'with strong organizational and problem-solving capability';
  return `Results-focused ${role} ${expClause}. Proven track record of improving day-to-day execution, collaborating across teams, and maintaining high quality standards.${
    skillPreview ? ` Skilled in ${skillPreview}.` : ''
  }${latestDegree ? ` Holds a ${latestDegree}${latestInst ? ` (${latestInst})` : ''}.` : ''}`;
}

export function suggestFreeAiSkills(jobTitle: string): string[] {
  const domain = detectDomain(jobTitle);
  switch (domain) {
    case 'tech':
      return [
        'TypeScript / JavaScript',
        'React & Modern Web UI',
        'REST APIs & Databases',
        'Git & Version Control',
        'Automated Testing',
        'Agile Problem Solving',
      ];
    case 'finance':
      return [
        'Financial Reporting & Reconciliation',
        'MS Excel & Pivot Tables',
        'VAT, Tax & Compliance',
        'Tally / QuickBooks ERP',
        'Budget Forecasting',
        'Audit Documentation',
      ];
    case 'sales':
      return [
        'Client Relationship Management',
        'B2B & Retail Sales Growth',
        'Digital Marketing & Campaigns',
        'Negotiation & Lead Conversion',
        'Market Research',
        'MS PowerPoint & Presentations',
      ];
    case 'education':
      return [
        'Curriculum & Lesson Planning',
        'Classroom Assessment',
        'Student Mentoring',
        'Academic Record Management',
        'Bilingual Communication',
        'MS Office Suite',
      ];
    case 'healthcare':
      return [
        'Patient Care & Triage',
        'Clinical Documentation',
        'Medication Safety Compliance',
        'Diagnostic Coordination',
        'Emergency Readiness',
        'Electronic Health Records',
      ];
    case 'operations':
      return [
        'Office Administration & Scheduling',
        'MS Excel & Data Reporting',
        'Vendor & Procurement Coordination',
        'Record & File Management',
        'Cross-Team Communication',
        'SOP & Compliance Execution',
      ];
    default:
      return [
        'MS Office (Word, Excel, PowerPoint)',
        'Written & Verbal Communication',
        'Time & Priority Management',
        'Documentation & Reporting',
        'Team Collaboration',
        'Customer Service',
      ];
  }
}

export function polishFreeAiExperienceDetails(
  role: string,
  company: string,
  currentDetails: string
): string {
  const cleanRole = role.trim() || 'team member';
  const cleanCompany = company.trim();
  const raw = currentDetails.trim();
  const domain = detectDomain(cleanRole);

  if (raw.length > 20) {
    // Polish existing user notes into crisp executive resume phrasing
    const sentences = raw
      .split(/[\n.;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const cap = s.charAt(0).toUpperCase() + s.slice(1);
        return /^(managed|led|coordinated|developed|built|maintained|assisted|handled|prepared|executed|delivered|streamlined)/i.test(
          cap
        )
          ? cap
          : `Executed ${cap.charAt(0).toLowerCase() + cap.slice(1)}`;
      });
    return `${sentences.join('. ')}.`;
  }

  const orgPhrase = cleanCompany ? ` at ${cleanCompany}` : '';
  switch (domain) {
    case 'tech':
      return `Designed, built, and maintained reliable application workflows as ${cleanRole}${orgPhrase}. Collaborated on feature delivery, bug resolution, and performance optimization.`;
    case 'finance':
      return `Prepared accurate financial statements, reconciliations, and compliance reports as ${cleanRole}${orgPhrase}. Streamlined ledger tracking and supported timely monthly closings.`;
    case 'sales':
      return `Drove client acquisition, account retention, and revenue targets as ${cleanRole}${orgPhrase}. Coordinated proposals, pipeline follow-ups, and market feedback reporting.`;
    case 'education':
      return `Delivered structured instruction, lesson plans, and student progress evaluations as ${cleanRole}${orgPhrase}. Fostered an organized, supportive learning environment.`;
    default:
      return `Coordinated daily operations, documentation, and stakeholder communication as ${cleanRole}${orgPhrase}. Improved turnaround accuracy and ensured consistent compliance with internal timelines.`;
  }
}
