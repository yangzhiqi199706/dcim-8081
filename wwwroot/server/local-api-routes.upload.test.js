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

  // Sanitize script/event handlers from uploaded SVG
  const svgName = 'same-name-overwrite-test.svg';
  const svgPath = path.join(uploadDir, svgName);
  let svgResp;
  handlers['/api/local/upload'](
    { body: { fileName: svgName, fileData: `data:image/svg+xml;base64,${Buffer.from('<svg onload="alert(1)"><script>alert(2)</script><rect width="10" height="10"/></svg>').toString('base64')}` } },
    { json(p) { svgResp = p; } }
  );
  assert.strictEqual(svgResp.code, 100);
  const sanitizedSvg = fs.readFileSync(svgPath, 'utf8');
  assert.strictEqual(sanitizedSvg.includes('<script'), false);
  assert.strictEqual(sanitizedSvg.includes('onload='), false);
  assert.strictEqual(sanitizedSvg.includes('<rect'), true);
  fs.unlinkSync(svgPath);
} finally {
  removeTestFiles();
}

console.log('Same-name upload overwrite test passed');
