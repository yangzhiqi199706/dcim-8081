const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { attachLocalApiRoutes } = require('./local-api-routes');

const uploadDir = path.resolve(__dirname, '../public/Images/uploads');
const fileName = 'same-name-overwrite-test.png';
const filePath = path.join(uploadDir, fileName);
const timestampFilePattern = /^same-name-overwrite-test_\d+\.png$/;
const handlers = {};

attachLocalApiRoutes({
  post(route, handler) {
    handlers[route] = handler;
  },
});

function upload(content) {
  let response;
  handlers['/api/local/upload'](
    {
      body: {
        fileName,
        fileData: `data:image/png;base64,${Buffer.from(content).toString('base64')}`,
      },
    },
    {
      json(payload) {
        response = payload;
      },
    }
  );
  return response;
}

function removeTestFiles() {
  if (!fs.existsSync(uploadDir)) return;
  fs.readdirSync(uploadDir).forEach((name) => {
    if (name === fileName || timestampFilePattern.test(name)) {
      fs.unlinkSync(path.join(uploadDir, name));
    }
  });
}

try {
  removeTestFiles();

  assert.strictEqual(upload('first image').code, 100);
  const secondResult = upload('second image');

  assert.strictEqual(secondResult.code, 100);
  assert.strictEqual(secondResult.data.imgUrl, `Images/uploads/${fileName}`);
  assert.strictEqual(fs.readFileSync(filePath, 'utf8'), 'second image');
  assert.deepStrictEqual(
    fs.readdirSync(uploadDir).filter((name) => name === fileName || timestampFilePattern.test(name)),
    [fileName]
  );

  // Reject non-image extensions such as .html
  let htmlResp;
  handlers['/api/local/upload'](
    { body: { fileName: 'xss.html', fileData: `data:text/html;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}` } },
    { json(p) { htmlResp = p; } }
  );
  assert.strictEqual(htmlResp.code, 400);
  assert.strictEqual(fs.existsSync(path.join(uploadDir, 'xss.html')), false);

  // Sanitize script/event handlers from uploaded SVG (including bypass forms)
  const svgName = 'same-name-overwrite-test.svg';
  const svgPath = path.join(uploadDir, svgName);
  const maliciousSvg = [
    '<svg onload="alert(1)" onclick=alert(2)>',
    '<script>alert(3)</script>',
    '<script href="data:text/javascript,alert(4)"/>',
    '<iframe src="https://evil.example"></iframe>',
    '<a href="&#x6a;avascript:alert(5)">x</a>',
    '<a xlink:href=javascript:alert(6)>y</a>',
    '<image href="data:image/svg+xml;base64,PHN2Zz4="/>',
    '<image href="data:image/png;base64,AAAA"/>',
    '<rect width="10" height="10"/>',
    '</svg>',
  ].join('');
  let svgResp;
  handlers['/api/local/upload'](
    { body: { fileName: svgName, fileData: `data:image/svg+xml;base64,${Buffer.from(maliciousSvg).toString('base64')}` } },
    { json(p) { svgResp = p; } }
  );
  assert.strictEqual(svgResp.code, 100);
  const sanitizedSvg = fs.readFileSync(svgPath, 'utf8');
  assert.strictEqual(/<script/i.test(sanitizedSvg), false);
  assert.strictEqual(/<iframe/i.test(sanitizedSvg), false);
  assert.strictEqual(/onload=/i.test(sanitizedSvg), false);
  assert.strictEqual(/onclick=/i.test(sanitizedSvg), false);
  assert.strictEqual(/javascript:/i.test(sanitizedSvg), false);
  assert.strictEqual(/&#x6a;/i.test(sanitizedSvg), false);
  assert.strictEqual(/image\/svg\+xml/i.test(sanitizedSvg), false);
  assert.strictEqual(sanitizedSvg.includes('data:image/png;base64,AAAA'), true);
  assert.strictEqual(sanitizedSvg.includes('<rect'), true);
  fs.unlinkSync(svgPath);

  // Page read must NOT fuzzy-fallback to backup files when exact page is missing
  const pageDir = path.resolve(__dirname, '../public/Images/page');
  fs.mkdirSync(pageDir, { recursive: true });
  const backupTestFile = path.join(pageDir, 'strict-lookup-unit_20260101.txt');
  const atomicPageName = 'atomic-save-unit.txt';
  const atomicPageFile = path.join(pageDir, atomicPageName);
  const atomicBackupFile = `${atomicPageFile}.bak`;
  try {
    fs.writeFileSync(backupTestFile, '{}', 'utf8');
    let missingResp;
    handlers['/api/local/imgData'](
      { body: { action: 'page', name: 'strict-lookup-unit.txt' } },
      { json(p) { missingResp = p; } }
    );
    assert.strictEqual(missingResp.code, 400);

    // Atomic page save writes file cleanly and keeps .bak of previous content
    let save1;
    handlers['/api/local/savePage'](
      { body: { name: atomicPageName, pagecon: '{"v":1}' } },
      { json(p) { save1 = p; } }
    );
    assert.strictEqual(save1.code, 100);
    let save2;
    handlers['/api/local/savePage'](
      { body: { name: atomicPageName, pagecon: '{"v":2}' } },
      { json(p) { save2 = p; } }
    );
    assert.strictEqual(save2.code, 100);
    assert.strictEqual(fs.readFileSync(atomicPageFile, 'utf8'), '{"v":2}');
    assert.strictEqual(fs.readFileSync(atomicBackupFile, 'utf8'), '{"v":1}');
  } finally {
    [backupTestFile, atomicPageFile, atomicBackupFile].forEach((p) => {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    });
  }

  // ZIP import with conflicting image bytes preserves existing upload and rewrites imported TXT ref
  const crypto = require('crypto');
  const existingConflictPath = path.join(uploadDir, 'zip-conflict-unit.png');
  const importPagePath = path.join(pageDir, 'zip-conflict-page.txt');
  const existingBytes = Buffer.from('existing-local-image');
  const importedBytes = Buffer.from('incoming-zip-image');
  const expectedHash = crypto.createHash('sha256').update(importedBytes).digest('hex').slice(0, 8);
  const renamedConflictPath = path.join(uploadDir, `zip-conflict-unit_imp_${expectedHash}.png`);
  try {
    fs.writeFileSync(existingConflictPath, existingBytes);
    // Build minimal stored ZIP buffer with page txt + conflicting image
    const makeZip = (files) => {
      const locals = [];
      const centrals = [];
      let offset = 0;
      files.forEach(({ name, data }) => {
        const nameBuf = Buffer.from(name, 'utf8');
        const local = Buffer.alloc(30 + nameBuf.length);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        nameBuf.copy(local, 30);
        locals.push(local, data);
        const central = Buffer.alloc(46 + nameBuf.length);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(offset, 42);
        nameBuf.copy(central, 46);
        centrals.push(central);
        offset += local.length + data.length;
      });
      const cd = Buffer.concat(centrals);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(files.length, 8);
      eocd.writeUInt16LE(files.length, 10);
      eocd.writeUInt32LE(cd.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...locals, cd, eocd]);
    };
    const zipBuf = makeZip([
      { name: 'zip-conflict-page.txt', data: Buffer.from('{"src":"Images/uploads/zip-conflict-unit.png"}', 'utf8') },
      { name: 'img/uploads/zip-conflict-unit.png', data: importedBytes },
    ]);
    let impResp;
    handlers['/api/local/exportImport'](
      { body: { fileName: 'bundle.zip', fileData: `data:application/zip;base64,${zipBuf.toString('base64')}` } },
      { json(p) { impResp = p; } }
    );
    assert.strictEqual(impResp.code, 100);
    assert.strictEqual(fs.readFileSync(existingConflictPath).equals(existingBytes), true);
    assert.strictEqual(fs.existsSync(renamedConflictPath), true);
    assert.strictEqual(fs.readFileSync(renamedConflictPath).equals(importedBytes), true);
    assert.strictEqual(
      fs.readFileSync(importPagePath, 'utf8'),
      `{"src":"Images/uploads/zip-conflict-unit_imp_${expectedHash}.png"}`
    );
  } finally {
    [existingConflictPath, renamedConflictPath, importPagePath].forEach((p) => {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    });
  }
} finally {
  removeTestFiles();
}

console.log('Same-name upload overwrite test passed');
