const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'monster';
const LABEL = 'Monster';
const HOMEPAGE = 'https://www.monster.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    q: q || '',
    where: location || '',
  });
  if (remote === true) params.set('et', 'Telecommute');

  const url = `${HOMEPAGE}/jobs/search?${params}`;
  const { data: html } = await getWithRetry(url, { headers: { Referer: HOMEPAGE } }, 2);

  const jobs = parseEmbeddedJson(html, limit);
  if (jobs.length) return jobs;
  return parseHtmlCards(html, limit);
}

function parseEmbeddedJson(html, limit) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  try {
    const data = JSON.parse(m[1]);
    const stack = [data];
    let results = null;
    while (stack.length && !results) {
      const n = stack.pop();
      if (!n || typeof n !== 'object') continue;
      if (Array.isArray(n.jobResults)) { results = n.jobResults; break; }
      if (Array.isArray(n.jobs)) { results = n.jobs; break; }
      for (const k of Object.keys(n)) stack.push(n[k]);
    }
    if (!Array.isArray(results)) return [];
    return results.slice(0, limit).map((r) => {
      const j = r.jobPosting || r.job || r;
      return normalizeJob({
        source_id: j.jobId || j.id || r.jobId,
        title: j.title || j.name,
        company: (j.hiringOrganization && j.hiringOrganization.name) || j.companyName || j.company,
        location: (j.jobLocation?.address?.addressLocality)
          || [j.jobLocation?.address?.addressLocality, j.jobLocation?.address?.addressRegion].filter(Boolean).join(', ')
          || j.locationName || j.location,
        employment_text: j.employmentType,
        posted_date_iso: j.datePosted || j.postedDate,
        apply_url: j.url || j.detailsPageUrl || j.jobUrl,
        description_snippet: j.description,
        salary_text: j.baseSalary?.value?.value ? String(j.baseSalary.value.value) : null,
      }, ID);
    }).filter((j) => j.title);
  } catch (_) {
    return [];
  }
}

function parseHtmlCards(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('article.job-cardstyle__JobCardComponent, [data-testid="JobCard"], .results-card').each((_, el) => {
    const card = $(el);
    const title = card.find('[data-testid="jobTitle"], h2 a, .title a').first().text();
    const company = card.find('[data-testid="company"], .company').first().text();
    const location = card.find('[data-testid="jobDetailLocation"], .location').first().text();
    const salary = card.find('[data-testid="jobDetailSalary"], .salary').first().text();
    const posted = card.find('[data-testid="jobDetailDateRecency"], .meta time').first().text();
    const link = card.find('[data-testid="jobTitle"] a, h2 a, .title a').first().attr('href');
    if (!title) return;
    jobs.push(normalizeJob({
      title,
      company,
      location,
      apply_url: link ? (link.startsWith('http') ? link : `${HOMEPAGE}${link}`) : null,
      salary_text: salary,
      posted_text: posted,
    }, ID));
  });
  return jobs.slice(0, limit);
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
