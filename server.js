#!/usr/bin/env node
require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');

const { ALL_IDS, PROVIDERS, list: listProviders } = require('./src/providers');
const { searchAll, searchSource } = require('./src/aggregator');
const cache = require('./src/utils/cache');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const REQUIRED_KEY = (process.env.API_KEY || '').trim();
const VERSION = '3.0.0';

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));

const PUBLIC_DIR = require('fs').existsSync(path.join(__dirname, 'public'))
  ? path.join(__dirname, 'public')
  : path.join(__dirname, 'Public');
app.use(express.static(PUBLIC_DIR));

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

function requireKey(req, res, next) {
  if (!REQUIRED_KEY) return next();
  const provided = (req.header('x-api-key') || req.query.api_key || '').trim();
  if (provided !== REQUIRED_KEY) {
    return res.status(401).json({ error: 'unauthorized', message: 'Invalid or missing API key. Pass X-API-Key header or api_key query param.' });
  }
  next();
}

app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    name: 'Job Search API',
    version: VERSION,
    server_time: new Date().toISOString(),
    auth_required: !!REQUIRED_KEY,
    sources: ALL_IDS,
    cache: cache.stats(),
  });
});

app.get('/v1/sources', (req, res) => {
  res.json({ status: 'ok', count: ALL_IDS.length, sources: listProviders() });
});

app.get('/v1/schema', (req, res) => {
  res.json({
    version: VERSION,
    job_object: {
      id:                  { type: 'string',  description: 'Stable hashed ID (jb_<src>_<hash>)' },
      source:              { type: 'enum',    values: ALL_IDS },
      source_id:           { type: 'string',  description: 'Native ID from the source board, when available' },
      title:               { type: 'string' },
      company:             { type: 'string' },
      location:            { type: 'string',  description: 'City, State / Country / Remote' },
      employment_type:     { type: 'enum',    values: ['full_time','part_time','contract','internship','temporary'] },
      experience_level:    { type: 'enum',    values: ['entry','mid','senior','executive'] },
      salary_min:          { type: 'number',  nullable: true },
      salary_max:          { type: 'number',  nullable: true },
      salary_currency:     { type: 'string',  default: 'USD' },
      salary_period:       { type: 'enum',    values: ['HOUR','WEEK','MONTH','YEAR'], nullable: true },
      posted_date:         { type: 'string',  description: 'ISO 8601, nullable' },
      apply_url:           { type: 'string' },
      description_snippet: { type: 'string',  nullable: true },
      skills:              { type: 'array',   items: 'string' },
      remote:              { type: 'boolean' },
      easy_apply:          { type: 'boolean' },
      company_rating:      { type: 'number',  nullable: true },
      company_logo:        { type: 'string',  nullable: true },
      sponsored:           { type: 'boolean' },
    },
    query_parameters: {
      q:                  { type: 'string',  required: true,  description: 'Search keywords or job title' },
      location:           { type: 'string',  required: false, description: 'City, State, or country' },
      sources:            { type: 'string',  required: false, description: `Comma-separated list of: ${ALL_IDS.join(', ')}` },
      remote:             { type: 'boolean', required: false },
      salary_min:         { type: 'number',  required: false, description: 'Minimum annual salary (USD). Filters out jobs whose max < this. Jobs without salary data are dropped when set.' },
      salary_max:         { type: 'number',  required: false, description: 'Maximum annual salary (USD). Filters out jobs whose min > this.' },
      results_per_source: { type: 'integer', required: false, default: 10, max: 50 },
      dedupe:             { type: 'boolean', required: false, default: true, description: '/v1/search only' },
    },
  });
});

app.get('/v1/search', requireKey, async (req, res) => {
  try {
    if (!req.query.q) return res.status(400).json({ error: 'bad_request', message: 'q parameter is required' });
    const result = await searchAll(req.query);
    res.json({ status: 'ok', ...result });
  } catch (err) {
    console.error('search error:', err);
    res.status(500).json({ error: 'server_error', message: err.message });
  }
});

app.get('/v1/search/:source', requireKey, async (req, res) => {
  try {
    const { source } = req.params;
    if (!ALL_IDS.includes(source)) {
      return res.status(404).json({ error: 'unknown_source', message: `Valid sources: ${ALL_IDS.join(', ')}` });
    }
    if (!req.query.q) return res.status(400).json({ error: 'bad_request', message: 'q parameter is required' });
    const perSource = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const result = await searchSource(source, {
      q: req.query.q,
      location: req.query.location,
      remote: req.query.remote === 'true',
      limit: perSource,
      salary_min: req.query.salary_min,
      salary_max: req.query.salary_max,
    });
    res.json({ status: result.status === 'ok' ? 'ok' : 'partial', ...result });
  } catch (err) {
    console.error(`source ${req.params.source} error:`, err);
    res.status(500).json({ error: 'server_error', message: err.message });
  }
});

app.post('/v1/cache/clear', requireKey, (req, res) => {
  cache.clear();
  res.json({ status: 'ok', message: 'cache cleared', cache: cache.stats() });
});

app.use((req, res) => {
  if (req.path === '/' || req.path === '/index.html') {
    return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  }
  res.status(404).json({ error: 'not_found', message: `No route for ${req.method} ${req.path}` });
});

app.listen(PORT, () => {
  console.log(`\nJob Search API v${VERSION}`);
  console.log(`  → http://localhost:${PORT}`);
  console.log(`  → UI:     http://localhost:${PORT}/`);
  console.log(`  → Health: http://localhost:${PORT}/health`);
  console.log(`  → Search: http://localhost:${PORT}/v1/search?q=software+engineer&location=Remote`);
  console.log(`  Sources: ${ALL_IDS.join(', ')}`);
  console.log(`  Auth:    ${REQUIRED_KEY ? 'API key required (X-API-Key)' : 'open (no API_KEY set)'}\n`);
});
