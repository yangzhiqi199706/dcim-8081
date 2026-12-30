const fs = require('fs');
const path = require('path');
const { deflateRawSync } = require('zlib');

const dir = path.resolve(__dirname, '../src/i18n/dictionaries');
const source = fs.readFileSync(path.join(dir, 'auto.js'), 'utf8');
const output = {};
let locale;
for (const line of source.split(/\r?\n/)) {
  const header = line.match(/^  '([^']+)': \{$/);
  if (header) {
    locale = header[1];
    output[locale] = {};
    continue;
  }
  if (!line.startsWith('    ')) continue;
  const entry = line.match(/^    (k\d+): (".*"),?$/s);
  if (!entry || !locale) throw new Error('Unexpected auto dictionary entry ' + line.slice(0, 24));
  const value = JSON.parse(entry[2]);
  output[locale][entry[1]] = value;
}

// Store identical translations once. Keep ordinary labels directly readable.
const common = {};
for (const [key, value] of Object.entries(output['zh-CN'])) {
  if (output['en-US'][key] !== value) continue;
  common[key] = value;
  delete output['en-US'][key];
  delete output['zh-CN'][key];
}
output.common = common;
for (const labels of Object.values(output)) {
  for (const [key, value] of Object.entries(labels)) {
    if (value.length > 4096) {
      labels[key] = { deflated: deflateRawSync(value, { level: 9 }).toString('base64') };
    }
  }
}
const target = path.join(dir, 'autoRuntime.json');
const result = JSON.stringify(output, null, 2) + '\n';
if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== result) fs.writeFileSync(target, result);
