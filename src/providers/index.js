const linkedin    = require('./linkedin');
const indeed      = require('./indeed');
const glassdoor   = require('./glassdoor');
const dice        = require('./dice');
const monster     = require('./monster');
const simplyhired = require('./simplyhired');
const ziprecruiter = require('./ziprecruiter');

const PROVIDERS = { linkedin, indeed, glassdoor, dice, monster, simplyhired, ziprecruiter };
const ALL_IDS = Object.keys(PROVIDERS);

function get(id) {
  return PROVIDERS[id] || null;
}

function list() {
  return ALL_IDS.map((id) => ({ id, label: PROVIDERS[id].label, homepage: PROVIDERS[id].homepage }));
}

module.exports = { PROVIDERS, ALL_IDS, get, list };
