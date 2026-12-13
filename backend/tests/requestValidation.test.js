const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRequest } = require('../src/middleware/validateRequest');
const { schemas } = require('../src/middleware/requestSchemas');

function runValidation(validation, req) {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;
  validation(req, res, () => { nextCalled = true; });
  return { res, nextCalled };
}

test('registration rejects malformed email, short password, and unknown fields', () => {
  const validate = validateRequest({ body: schemas.register });
  const malformed = runValidation(validate, {
    body: { email: 'not-an-email', password: 'short', role: 'STUDENT', isAdmin: true },
    params: {},
    query: {},
  });
  assert.equal(malformed.res.statusCode, 400);
  assert.equal(malformed.nextCalled, false);
  assert.match(malformed.res.body.errors[0], /unsupported field/);

  const valid = runValidation(validate, {
    body: { email: 'person@example.com', password: 'safe-password', fullName: 'A User', role: 'student' },
    params: {},
    query: {},
  });
  assert.equal(valid.res.statusCode, 200);
  assert.equal(valid.nextCalled, true);
});

test('task validation rejects invalid filters, dates, and checklist entries', () => {
  const filters = runValidation(validateRequest({ query: schemas.taskListQuery }), {
    query: { status: 'UNKNOWN' },
    params: {},
  });
  assert.equal(filters.res.statusCode, 400);

  const task = runValidation(validateRequest({ body: schemas.createTask }), {
    body: { title: 'Review notes', dueDate: '2026-02-30', checklist: [{ text: '', completed: 'yes' }] },
    params: {},
    query: {},
  });
  assert.equal(task.res.statusCode, 400);
  assert.match(task.res.body.errors[0], /dueDate/);
});

test('project updates require at least one valid supported field', () => {
  const validate = validateRequest({
    params: schemas.projectParams,
    body: schemas.updateProject,
  });
  const empty = runValidation(validate, {
    params: { id: 'my-project' },
    body: {},
    query: {},
  });
  assert.equal(empty.res.statusCode, 400);

  const massAssignment = runValidation(validate, {
    params: { id: 'my-project' },
    body: { name: 'Updated project', owner_id: 'attacker' },
    query: {},
  });
  assert.equal(massAssignment.res.statusCode, 400);
});

test('agent and project route parameters reject invalid identifiers', () => {
  const invalidUuid = runValidation(validateRequest({
    params: schemas.taskParams,
    body: schemas.approval,
  }), {
    params: { id: 'not-a-uuid' },
    body: {},
    query: {},
  });
  assert.equal(invalidUuid.res.statusCode, 400);

  const badProjectSlug = runValidation(validateRequest({
    params: schemas.projectIdParams,
    body: schemas.sampleDataset,
  }), {
    params: { projectId: '../other-project' },
    body: { sampleType: 'customers' },
    query: {},
  });
  assert.equal(badProjectSlug.res.statusCode, 400);
});

test('multipart upload body accepts empty fields but restricts sample datasets', () => {
  const emptyUpload = runValidation(validateRequest({
    params: schemas.projectIdParams,
    body: schemas.uploadDataset,
  }), {
    params: { projectId: 'customer-core' },
    body: {},
    query: {},
  });
  assert.equal(emptyUpload.res.statusCode, 200);

  const invalidSample = runValidation(validateRequest({
    body: schemas.sampleDataset,
  }), {
    body: { sampleType: 'unknown' },
    params: {},
    query: {},
  });
  assert.equal(invalidSample.res.statusCode, 400);
});
