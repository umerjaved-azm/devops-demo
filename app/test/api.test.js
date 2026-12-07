// Integration tests: check the running app against a real MySQL and Mailpit.
// The app must already be running (in CI, the workflow starts it).
//
// To run locally (after docker compose up -d, inside the app folder):
//   APP_URL=http://localhost:3000 MAILPIT_URL=http://localhost:8050 npm test

const { test } = require('node:test');
const assert = require('node:assert');

const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const MAILPIT_URL = process.env.MAILPIT_URL || 'http://localhost:8025';

// A unique email per test run, so old data doesn't get in the way
const email = `ci-${Date.now()}@example.com`;

test('health: app and database are both OK', async () => {
  const res = await fetch(`${APP_URL}/health`);
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.strictEqual(body.database, 'connected');
});

test('a new message is saved in MySQL', async () => {
  const res = await fetch(`${APP_URL}/api/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'CI Test', email, message: 'Hello from GitHub Actions' }),
  });
  assert.strictEqual(res.status, 201);
  const body = await res.json();
  assert.ok(body.id > 0);
  assert.strictEqual(body.emailSent, true);
});

test('the message appears in the list', async () => {
  const res = await fetch(`${APP_URL}/api/messages`);
  assert.strictEqual(res.status, 200);
  const messages = await res.json();
  assert.ok(messages.some((m) => m.email === email), 'the new message should be in the list');
});

test('an empty form returns a 400 error', async () => {
  const res = await fetch(`${APP_URL}/api/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '' }),
  });
  assert.strictEqual(res.status, 400);
});

test('the email arrives in Mailpit', async () => {
  const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  const found = (body.messages || []).some((m) =>
    (m.To || []).some((to) => to.Address === email)
  );
  assert.ok(found, "this test's email should be in Mailpit");
});
