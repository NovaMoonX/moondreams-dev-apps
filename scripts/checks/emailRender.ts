import assert from 'node:assert/strict';

import {
  isLoadAllowed,
  toPageHtml,
} from '../../functions/src/email/renderEmailImage.ts';
import { isPublicAddress } from '../../functions/src/linkMetadata/safeFetch.ts';
import { toBody, withInlineImages } from '../../workers/email-router/index.js';

assert.equal(
  isLoadAllowed('https://cdn.store.example/logo.png', 'image'),
  true,
);
assert.equal(isLoadAllowed('data:image/png;base64,AAA', 'image'), true);
assert.equal(isLoadAllowed('https://fonts.example/a.woff2', 'font'), true);
assert.equal(isLoadAllowed('https://store.example/track.js', 'script'), false);
assert.equal(isLoadAllowed('https://store.example/', 'xhr'), false);
assert.equal(isLoadAllowed('https://store.example/frame', 'sub_frame'), false);
assert.equal(isLoadAllowed('http://169.254.169.254/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://10.0.0.4/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://[::1]/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://localhost:8080/x.png', 'image'), false);
assert.equal(
  isLoadAllowed('http://metadata.google.internal/x.png', 'image'),
  false,
);
assert.equal(isLoadAllowed('file:///etc/passwd', 'image'), false);
assert.equal(isLoadAllowed('http://metadata/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://localhost./x.png', 'image'), false);
assert.equal(isLoadAllowed('http://0.0.0.0/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://2130706433/x.png', 'image'), false);
assert.equal(isLoadAllowed('http://[::ffff:7f00:1]/x.png', 'image'), false);
[
  '127.0.0.1',
  '10.1.2.3',
  '169.254.169.254',
  '172.20.0.1',
  '192.168.1.1',
  '100.64.0.1',
  '0.0.0.0',
  '::1',
  '::',
  'fd00::1',
  'fe80::1',
  '::ffff:127.0.0.1',
  'not-an-ip',
].forEach((address) => assert.equal(isPublicAddress(address), false, address));
['8.8.8.8', '151.101.1.69', '2606:4700::1111'].forEach((address) =>
  assert.equal(isPublicAddress(address), true, address),
);
assert.equal(isLoadAllowed('ftp://store.example/x.png', 'image'), false);

const bare = toPageHtml('<p>Hi</p>');
assert.match(bare, /^<!doctype html>/);
assert.match(bare, /script-src 'none'/);
const withHead = toPageHtml(
  '<html><head><title>x</title></head><body></body></html>',
);
assert.match(withHead, /<head><meta charset="utf-8">/);
assert.equal(withHead.match(/<head/g)?.length, 1);

assert.equal(
  withInlineImages('<img src="cid:Logo@Store"><img src=cid:none>', [
    { contentId: '<logo@store>', mimeType: 'image/png', content: 'AAA' },
    { contentId: '<other>', mimeType: 'text/html', content: 'BBB' },
  ]),
  '<img src="data:image/png;base64,AAA"><img src=cid:none>',
);
assert.equal(withInlineImages('<p>plain</p>', []), '<p>plain</p>');
assert.equal(
  withInlineImages('<img src="cid:%E0%A4%A">', [
    { contentId: '<x>', mimeType: 'image/png', content: 'A' },
  ]),
  '<img src="cid:%E0%A4%A">',
);

console.log('emailRender: ok');

const bodySize = (body: string) => Buffer.byteLength(body);
const logo = {
  contentId: '<logo>',
  mimeType: 'image/png',
  content: 'A'.repeat(3_000_000),
};
const big = '<p>é</p>'.repeat(120_000) + '<img src="cid:logo">';
const withPictures = toBody({ to: 'x' }, { html: big, attachments: [logo] });
assert.ok(bodySize(withPictures) <= 5 * 1024 * 1024);
assert.match(JSON.parse(withPictures).html, /data:image\/png/);
const tooBig = toBody(
  { to: 'x' },
  { html: big, attachments: [{ ...logo, content: 'A'.repeat(5_000_000) }] },
);
assert.ok(bodySize(tooBig) <= 5 * 1024 * 1024);
assert.equal(JSON.parse(tooBig).html, big);
const huge = toBody(
  { to: 'x' },
  { html: 'ü'.repeat(4_000_000), attachments: [] },
);
assert.ok(bodySize(huge) <= 5 * 1024 * 1024);
assert.equal(JSON.parse(huge).html.length, 200 * 1024);
