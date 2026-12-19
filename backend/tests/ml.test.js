import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mlRoutes from '../routes/mlRoutes.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { mlClassifyRequestSchema } from '../schemas/mlSchemas.js';
import {
  areMlModelsPresent,
  classifyRequirementText,
  classifyProjectAnalysisSafely,
  splitProjectRequestIntoStatements,
} from '../services/mlClassifierService.js';

function createTestServer() {
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/ml', mlRoutes);
  app.use(errorHandler);
  return app;
}

async function postMlClassify(body) {
  const app = createTestServer();
  const server = app.listen(0);
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/ml/classify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    return { status: res.status, json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('ML model files exist inside backend/ml/models', () => {
  assert.equal(areMlModelsPresent(), true);
});

test('mlClassifyRequestSchema validates input and rejects empty/short values', () => {
  assert.equal(mlClassifyRequestSchema.safeParse({}).success, false);
  assert.equal(mlClassifyRequestSchema.safeParse({ text: '' }).success, false);
  assert.equal(mlClassifyRequestSchema.safeParse({ text: '   ' }).success, false);
  assert.equal(mlClassifyRequestSchema.safeParse({ text: 'abc' }).success, false);

  const valid = mlClassifyRequestSchema.safeParse({
    requirementText: '  The system shall allow users to export PDF reports.  ',
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.text, 'The system shall allow users to export PDF reports.');
});

test('POST /api/ml/classify predicts Functional Requirement without Stage 2 subtype or fake confidence', async () => {
  const { status, json } = await postMlClassify({
    text: 'The system shall allow customers to browse products and add items to a shopping cart.',
  });

  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.requirementType, 'Functional Requirement');
  assert.equal(json.data.nfrSubtype, null);
  assert.equal(json.data.stage2.applied, false);
  assert.equal(json.data.modelInfo.probabilitiesAvailable, false);
  assert.equal('confidence' in json.data, false);
  assert.equal('probability' in json.data, false);
});

test('POST /api/ml/classify predicts Security NFR subtype', async () => {
  const { status, json } = await postMlClassify({
    text: 'All user passwords must be encrypted and only authenticated administrators may access billing records.',
  });

  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.requirementType, 'Non-Functional Requirement');
  assert.equal(json.data.nfrSubtype, 'Security');
  assert.equal(json.data.stage2.applied, true);
  assert.equal(json.data.stage2.label, 'Security');
});

test('POST /api/ml/classify predicts Performance NFR subtype', async () => {
  const { status, json } = await postMlClassify({
    text: 'The system shall load search results within 2 seconds for up to 1,000 concurrent users.',
  });

  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.requirementType, 'Non-Functional Requirement');
  assert.equal(json.data.nfrSubtype, 'Performance');
  assert.equal(json.data.stage2.applied, true);
});

test('POST /api/ml/classify predicts Usability NFR subtype', async () => {
  const { status, json } = await postMlClassify({
    text: 'The website must be easy to learn and navigate for first-time non-technical users.',
  });

  assert.equal(status, 200);
  assert.equal(json.success, true);
  assert.equal(json.data.requirementType, 'Non-Functional Requirement');
  assert.equal(json.data.nfrSubtype, 'Usability');
  assert.equal(json.data.stage2.applied, true);
});

test('POST /api/ml/classify rejects invalid or empty input with HTTP 400', async () => {
  for (const badBody of [{}, { text: '' }, { text: '   ' }, { text: 'ok' }]) {
    const { status, json } = await postMlClassify(badBody);
    assert.equal(status, 400);
    assert.equal(json.success, false);
    assert.ok(typeof json.error === 'string' && json.error.length > 0);
  }
});

test('ML service handles missing model files and Python execution errors gracefully without breaking analysis', async () => {
  await assert.rejects(
    () =>
      classifyRequirementText('The system must encrypt all passwords.', {
        modelsDir: 'C:/nonexistent_briefready_models_dir',
      }),
    { statusCode: 503 }
  );

  await assert.rejects(
    () =>
      classifyRequirementText('The system must encrypt all passwords.', {
        pythonExecutable: 'nonexistent_python_binary_briefready_test',
      }),
    { statusCode: 503 }
  );

  const safeMissingModels = await classifyProjectAnalysisSafely(
    'Users must log in with encrypted passwords.',
    { modelsDir: 'C:/nonexistent_briefready_models_dir' }
  );
  assert.equal(safeMissingModels.available, false);
  assert.deepEqual(safeMissingModels.statements, []);

  const safeBadPython = await classifyProjectAnalysisSafely(
    'Users must log in with encrypted passwords.',
    { pythonExecutable: 'nonexistent_python_binary_briefready_test' }
  );
  assert.equal(safeBadPython.available, false);
  assert.deepEqual(safeBadPython.statements, []);
});

test('classifyProjectAnalysisSafely classifies multi-statement project request additively', async () => {
  const briefText = [
    'Customers should be able to browse products and place orders online.',
    'All user passwords must be encrypted and only admins can view payment logs.',
    'Search results must load within 2 seconds.',
  ].join('\n');

  const statements = splitProjectRequestIntoStatements(briefText);
  assert.equal(statements.length, 3);

  const result = await classifyProjectAnalysisSafely(briefText);
  assert.equal(result.available, true);
  assert.equal(result.summary.totalStatements, 3);
  assert.equal(result.summary.functionalCount, 1);
  assert.equal(result.summary.nonFunctionalCount, 2);
  assert.equal(result.statements[0].requirementType, 'Functional Requirement');
  assert.equal(result.statements[1].nfrSubtype, 'Security');
  assert.equal(result.statements[2].nfrSubtype, 'Performance');
});
