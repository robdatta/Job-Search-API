const crypto = require('crypto');

function jobId(source, ...parts) {
  const seed = [source, ...parts.filter(Boolean)].join('|');
  const hash = crypto.createHash('sha1').update(seed).digest('hex').slice(0, 10);
  return `jb_${source.slice(0, 2)}_${hash}`;
}

function cleanText(s) {
  if (!s) return '';
  return String(s).replace(/\s+/g, ' ').trim();
}

function parseSalary(text) {
  if (!text) return { min: null, max: null, currency: 'USD', period: null };
  const t = String(text).replace(/,/g, '');
  const currency = /£/.test(t) ? 'GBP' : /€/.test(t) ? 'EUR' : /CA\$|C\$/.test(t) ? 'CAD' : 'USD';
  const period = /\bhour|hr|\/hr|hourly/i.test(t) ? 'HOUR'
    : /\bweek|wk|weekly/i.test(t) ? 'WEEK'
    : /\bmonth|mo|monthly/i.test(t) ? 'MONTH'
    : /\byear|yr|annual|annually|\/yr/i.test(t) ? 'YEAR'
    : null;
  const nums = (t.match(/(\d+(?:\.\d+)?)\s*(k|m)?/gi) || [])
    .map((n) => {
      const m = n.match(/(\d+(?:\.\d+)?)\s*(k|m)?/i);
      if (!m) return null;
      let v = parseFloat(m[1]);
      if (m[2] && m[2].toLowerCase() === 'k') v *= 1000;
      if (m[2] && m[2].toLowerCase() === 'm') v *= 1000000;
      return v;
    })
    .filter((v) => v != null && v >= 5);
  if (!nums.length) return { min: null, max: null, currency, period };
  const min = Math.min(...nums);
  const max = nums.length > 1 ? Math.max(...nums) : null;
  return { min: Math.round(min), max: max ? Math.round(max) : null, currency, period };
}

function detectRemote(...fields) {
  return fields.some((f) => f && /\b(remote|work from home|wfh|telecommute|anywhere)\b/i.test(String(f)));
}

function detectEmploymentType(text) {
  if (!text) return null;
  const t = String(text).toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'internship';
  if (/\bcontract|contractor|c2c|1099\b/.test(t)) return 'contract';
  if (/\bpart[- ]?time\b/.test(t)) return 'part_time';
  if (/\btemp(orary)?\b/.test(t)) return 'temporary';
  if (/\bfull[- ]?time\b/.test(t)) return 'full_time';
  return null;
}

function detectExperienceLevel(title) {
  if (!title) return null;
  const t = title.toLowerCase();
  if (/\b(intern|trainee|graduate|entry|junior|jr\.?)\b/.test(t)) return 'entry';
  if (/\b(senior|sr\.?|staff|principal|lead)\b/.test(t)) return 'senior';
  if (/\b(director|head of|chief|vp|vice president|cto|cio|ceo)\b/.test(t)) return 'executive';
  return 'mid';
}

function parsePostedDate(text) {
  if (!text) return null;
  const t = String(text).trim().toLowerCase();
  const now = Date.now();
  if (/just posted|today|few (minutes|hours) ago|active/i.test(t)) return new Date(now).toISOString();
  const rel = t.match(/(\d+)\s*\+?\s*(minute|hour|day|week|month)s?\s*ago/);
  if (rel) {
    const n = parseInt(rel[1], 10);
    const unit = rel[2];
    const ms = unit === 'minute' ? n * 60e3
      : unit === 'hour' ? n * 3600e3
      : unit === 'day' ? n * 86400e3
      : unit === 'week' ? n * 7 * 86400e3
      : n * 30 * 86400e3;
    return new Date(now - ms).toISOString();
  }
  const iso = Date.parse(text);
  if (!isNaN(iso)) return new Date(iso).toISOString();
  return null;
}

function normalizeJob(raw, source) {
  const title = cleanText(raw.title);
  const company = cleanText(raw.company);
  const location = cleanText(raw.location);
  const sal = raw.salary_min != null || raw.salary_max != null
    ? { min: raw.salary_min ?? null, max: raw.salary_max ?? null, currency: raw.salary_currency || 'USD', period: raw.salary_period || null }
    : parseSalary(raw.salary_text);
  const remote = raw.remote != null ? !!raw.remote : detectRemote(title, location, raw.description_snippet);
  const employment_type = raw.employment_type || detectEmploymentType(raw.employment_text || title);
  const experience_level = raw.experience_level || detectExperienceLevel(title);
  const posted_date = raw.posted_date_iso || parsePostedDate(raw.posted_text);

  return {
    id: jobId(source, raw.source_id || raw.apply_url || title + company + location),
    source,
    source_id: raw.source_id || null,
    title,
    company,
    location: location || (remote ? 'Remote' : ''),
    employment_type,
    experience_level,
    salary_min: sal.min,
    salary_max: sal.max,
    salary_currency: sal.currency,
    salary_period: sal.period,
    posted_date,
    apply_url: raw.apply_url || null,
    description_snippet: cleanText(raw.description_snippet) || null,
    skills: Array.isArray(raw.skills) ? raw.skills.slice(0, 8) : [],
    remote,
    easy_apply: !!raw.easy_apply,
    company_rating: raw.company_rating ?? null,
    company_logo: raw.company_logo || null,
    sponsored: !!raw.sponsored,
  };
}

function dedupe(jobs) {
  const seen = new Map();
  for (const j of jobs) {
    const key = [j.title, j.company, j.location].map((x) => (x || '').toLowerCase().replace(/\s+/g, ' ').trim()).join('|');
    if (!seen.has(key)) seen.set(key, j);
  }
  return Array.from(seen.values());
}

module.exports = { jobId, cleanText, parseSalary, detectRemote, detectEmploymentType, detectExperienceLevel, parsePostedDate, normalizeJob, dedupe };
