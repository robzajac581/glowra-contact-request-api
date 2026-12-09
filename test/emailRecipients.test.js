// sendConsultationRequestEmail recipients: CC default, override and opt-out.
// The SendGrid send call is stubbed; nothing leaves the process.

const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.SENDGRID_API_KEY = 'SG.test-not-real';
const sgMail = require('@sendgrid/mail');
const sent = [];
sgMail.send = async (msg) => { sent.push(msg); };
const { sendConsultationRequestEmail } = require('../utils/emailService');

const req = { requestId: 'r1', clinicName: 'C', firstName: 'A', lastName: 'B', email: 'a@b.co', selectedProcedures: [], createdAt: new Date('2026-12-01T00:00:00Z') };

async function sendWith(cc) {
  if (cc === undefined) delete process.env.CONSULTATION_REQUEST_EMAIL_CC;
  else process.env.CONSULTATION_REQUEST_EMAIL_CC = cc;
  sent.length = 0;
  const r = await sendConsultationRequestEmail(req);
  assert.equal(r.success, true);
  return sent[0];
}

test('CCs prathik96@gmail.com by default', async () => {
  assert.deepEqual((await sendWith(undefined)).cc, ['prathik96@gmail.com']);
});

test('accepts a comma-separated CC list', async () => {
  assert.deepEqual((await sendWith('x@y.co, z@y.co')).cc, ['x@y.co', 'z@y.co']);
});

test('empty string sends no CC', async () => {
  assert.equal((await sendWith('')).cc, undefined);
});
