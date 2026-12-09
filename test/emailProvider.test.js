// Provider switch: Resend when RESEND_API_KEY is set, SendGrid otherwise.
// fetch and the SendGrid send call are stubbed; nothing leaves the process.

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.SENDGRID_API_KEY = 'SG.test-not-real';
const sgMail = require('@sendgrid/mail');
const sgSent = [];
sgMail.send = async (msg) => { sgSent.push(msg); };

const fetchCalls = [];
let fetchResponse;
global.fetch = async (url, opts) => {
  fetchCalls.push({ url, opts, body: JSON.parse(opts.body) });
  return fetchResponse;
};

const { sendConsultationRequestEmail, sendClinicListingEmail } = require('../utils/emailService');

const consult = { requestId: 'r1', clinicName: 'C', firstName: 'A', lastName: 'B', email: 'a@b.co', selectedProcedures: [], createdAt: new Date('2026-12-01T00:00:00Z') };
const listing = { requestId: 'l1', clinicName: 'C', city: 'X', state: 'FL', email: 'a@b.co', requestType: 'new', createdAt: new Date('2026-12-01T00:00:00Z') };

beforeEach(() => {
  sgSent.length = 0;
  fetchCalls.length = 0;
  fetchResponse = { ok: true, status: 200, json: async () => ({ id: 'em_1' }) };
  delete process.env.RESEND_API_KEY;
  delete process.env.CONSULTATION_REQUEST_EMAIL_CC;
});

test('uses SendGrid when RESEND_API_KEY is unset', async () => {
  const r = await sendConsultationRequestEmail(consult);
  assert.equal(r.success, true);
  assert.equal(sgSent.length, 1);
  assert.equal(fetchCalls.length, 0);
});

test('uses Resend when RESEND_API_KEY is set, with to/cc arrays', async () => {
  process.env.RESEND_API_KEY = 're_test';
  const r = await sendConsultationRequestEmail(consult);
  assert.equal(r.success, true);
  assert.equal(sgSent.length, 0);
  const call = fetchCalls[0];
  assert.equal(call.url, 'https://api.resend.com/emails');
  assert.equal(call.opts.headers.Authorization, 'Bearer re_test');
  assert.deepEqual(call.body.to, ['csrequestforwarding@glowra.com']);
  assert.deepEqual(call.body.cc, ['prathik96@gmail.com']);
  assert.equal(call.body.from, 'noreply@glowra.com');
  assert.match(call.body.subject, /New Consultation Request/);
  assert.equal(typeof call.body.text, 'string');
});

test('Resend: no cc field when CC is disabled', async () => {
  process.env.RESEND_API_KEY = 're_test';
  process.env.CONSULTATION_REQUEST_EMAIL_CC = '';
  await sendConsultationRequestEmail(consult);
  assert.equal('cc' in fetchCalls[0].body, false);
});

test('Resend: API error message is returned as the failure reason', async () => {
  process.env.RESEND_API_KEY = 're_test';
  fetchResponse = { ok: false, status: 403, json: async () => ({ message: 'The glowra.com domain is not verified' }) };
  const r = await sendConsultationRequestEmail(consult);
  assert.deepEqual(r, { success: false, error: 'The glowra.com domain is not verified' });
});

test('Resend: network failure is returned as a failure, not thrown', async () => {
  process.env.RESEND_API_KEY = 're_test';
  const saved = global.fetch;
  global.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND'); };
  try {
    const r = await sendConsultationRequestEmail(consult);
    assert.deepEqual(r, { success: false, error: 'getaddrinfo ENOTFOUND' });
  } finally {
    global.fetch = saved;
  }
});

test('clinic listing emails also go through Resend', async () => {
  process.env.RESEND_API_KEY = 're_test';
  const r = await sendClinicListingEmail(listing);
  assert.equal(r.success, true);
  assert.deepEqual(fetchCalls[0].body.to, ['list@glowra.com']);
  assert.equal('cc' in fetchCalls[0].body, false);
});
