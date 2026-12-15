const fs = require('node:fs');
const path = require('node:path');

// Only the temporary root-level logs from the feature-parity review are disposable.
// Keep application logs and the committed evidence in docs/ui-redesign untouched.
const workspace = path.resolve(__dirname, '../..');
const temporaryLogs = [
  'feature-parity-build.log',
  'feature-parity-legacy-final.log',
  'feature-parity-types.log',
  'feature-parity-unit-final.log',
  'feature-parity-unit.log',
];

for (const name of temporaryLogs) {
  const target = path.join(workspace, name);
  try {
    const entry = fs.lstatSync(target);
    if (entry.isFile() && !entry.isSymbolicLink()) fs.unlinkSync(target);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Chưa dọn được ${name}; file có thể đang được sử dụng.`);
  }
}
