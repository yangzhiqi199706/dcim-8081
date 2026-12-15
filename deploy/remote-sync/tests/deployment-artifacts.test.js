const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => {
  const target = path.join(root, relativePath);
  return fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
};

test('sudoers grants only fixed dcim service operations', () => {
  const source = read('vibuilder-remote-sync.sudoers');

  assert.match(source, /\/usr\/bin\/systemctl is-active dcim\.service/);
  assert.match(source, /\/usr\/bin\/systemctl stop dcim\.service/);
  assert.match(source, /\/usr\/bin\/systemctl start dcim\.service/);
  assert.doesNotMatch(source, /\*/);
  assert.doesNotMatch(source, /ALL=\(root\) NOPASSWD: ALL/);
});

test('bootstrap snippet registers the maintenance gate once', () => {
  const source = read('bootstrap.snippet.php');

  assert.match(source, /VIBUILDER_REMOTE_SYNC_BOOTSTRAP/);
  assert.match(source, /RemoteSyncMaintenance\.php/);
  assert.match(source, /RemoteSyncMaintenance::register\(\)/);
});

test('installer backs up changed files and validates sudoers', () => {
  const source = read('install.sh');

  assert.match(source, /deploy-backups/);
  assert.match(source, /routes\.php/);
  assert.match(source, /bootstrap\.php/);
  assert.match(source, /visudo -cf/);
  assert.match(source, /VIBUILDER_REMOTE_SYNC_ROUTES/);
  assert.match(source, /VIBUILDER_REMOTE_SYNC_BOOTSTRAP/);
});

test('Images rollback becomes active immediately after the old directory is staged', () => {
  const source = read('scripts/remote-sync-worker.php');
  const oldDirectoryMove = source.indexOf("rename($this->imagesDirectory, $this->rollbackImagesDirectory)");
  const rollbackFlag = source.indexOf('$this->imagesSwapped = true', oldDirectoryMove);
  const newDirectoryMove = source.indexOf("rename($stagedImages, $this->imagesDirectory)", oldDirectoryMove);

  assert.notEqual(oldDirectoryMove, -1);
  assert.notEqual(rollbackFlag, -1);
  assert.notEqual(newDirectoryMove, -1);
  assert.ok(rollbackFlag < newDirectoryMove, 'rollback must be armed before moving the replacement into place');
});
