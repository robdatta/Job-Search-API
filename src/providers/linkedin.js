const cheerio = require('cheerio');
const { getWithRetry } = require('../utils/http');
const { normalizeJob } = require('../utils/normalize');

const ID = 'linkedin';
const LABEL = 'LinkedIn';
const HOMEPAGE = 'https://www.linkedin.com';

async function search({ q, location, limit = 20, remote }) {
  const params = new URLSearchParams({
    keywords: q || '',
    location: location || 'United States',
    start: '0',
  });
  if (remote === true) params.set('f_WT', '2');

  const url = `${HOMEPAGE}/jobs-guest/jobs/api/seeMoreJobPostings/search?${params}`;
  const { data: html } = await getWithRetry(url, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml',
      'Referer': `${HOMEPAGE}/jobs/search?${params}`,
    },
  }, 2);

  const $ = cheerio.load(html);
  const jobs = [];

  $('li').each((_, li) => {
    const card = $(li).find('.base-card, .base-search-card, .job-search-card').first();
    if (!card.length) return;
    const title = card.find('.base-search-card__title, h3.base-search-card__title').text();
    const company = (card.find('h4.base-search-card__subtitle a').first().text() || card.find('.base-search-card__subtitle').first().text()).trim();
    const location = card.find('.job-search-card__location').text();
    const apply_url = card.find('a.base-card__full-link, a.base-search-card__metadata-link').attr('href');
    const postedText = card.find('time').attr('datetime') || card.find('time').text();
    const easyApply = !!card.find('.job-search-card__easy-apply-label').length;
    const sponsored = !!card.find('.job-search-card__benefits, .job-posting-benefits--promoted').length;
    if (!title) return;
    jobs.push(normalizeJob({
      source_id: card.attr('data-entity-urn') || apply_url,
      title,
      company,
      location,
      apply_url: apply_url ? apply_url.split('?')[0] : null,
      posted_date_iso: /^\d{4}-\d{2}-\d{2}/.test(postedText) ? postedText : null,
      posted_text: postedText,
      easy_apply: easyApply,
      sponsored,
    }, ID));
  });

  return jobs.slice(0, limit);
}

module.exports = { id: ID, label: LABEL, homepage: HOMEPAGE, search };
