const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'ziprecruiter';
const LABEL = 'ZipRecruiter';
const HOMEPAGE = 'https://www.ziprecruiter.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    search: q || '',
    location: location || '',
  });
  if (remote === true) params.set('refine_by_location_type', 'only_remote');

  const url = `${HOMEPAGE}/jobs-search?${params}`;
  const { data: html } = await getWithRetry(url, { headers: { Referer: HOMEPAGE } }, 2);

  const jobs = parseJsonLd(html, limit);
  if (jobs.length) return jobs;
  return parseHtmlCards(html, limit);
}

function parseJsonLd(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    if (jobs.length >= limit) return false;
    try {
      const data = JSON.parse($(el).text());
      const items = Array.isArray(data) ? data : (data['@graph'] || [data]);
      for (const it of items) {
        if (jobs.length >= limit) break;
        if (it['@type'] !== 'JobPosting') continue;
        jobs.push(normalizeJob({
          source_id: it.identifier?.value || it.url,
          title: it.title,
          company: it.hiringOrganization?.name,
          location: [it.jobLocation?.address?.addressLocality, it.jobLocation?.address?.addressRegion].filter(Boolean).join(', '),
          employment_text: it.employmentType,
          posted_date_iso: it.datePosted,
          apply_url: it.url,
          description_snippet: stripHtml(it.description).slice(0, 280),
          salary_text: it.baseSalary?.value?.value || it.baseSalary?.value || null,
          remote: it.jobLocationType === 'TELECOMMUTE',
        }, ID));
      }
    } catch (_) {}
  });
  return jobs;
}

function parseHtmlCards(html, limit) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('article.job_result, .job_content, [data-testid="job-card"]').each((_, el) => {
    const card = $(el);
    const title = card.find('h2.job_title a, [data-testid="job-card-title"]').first().text();
    const company = card.find('a.t_org_link, .hiring_company, [data-testid="job-card-company"]').first().text();
    const location = card.find('.location, [data-testid="job-card-location"]').first().text();
    const snippet = card.find('p.job_snippet, [data-testid="job-card-description"]').first().text();
    const salary = card.find('.perk_item.perk_pay, [data-testid="job-card-salary"]').first().text();
    const link = card.find('h2.job_title a, [data-testid="job-card-title"] a').first().attr('href');
    if (!title) return;
    jobs.push(normalizeJob({
      title,
      company,
      location,
      apply_url: link ? (link.startsWith('http') ? link : `${HOMEPAGE}${link}`) : null,
      description_snippet: snippet,
      salary_text: salary,
    }, ID));
  });
  return jobs.slice(0, limit);
}

function stripHtml(s) {
  if (!s) return '';
  return String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
