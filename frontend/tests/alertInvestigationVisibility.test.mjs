import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAlertInvestigationVisibility } from '../src/pages/app/alertInvestigationVisibility.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pageSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/app/AlertInvestigationPage.tsx'),
  'utf8'
);

test('Admin alert view hides investigation sections A, B, C, and D while retaining intake & oversight', () => {
  const adminView = getAlertInvestigationVisibility(true);

  assert.equal(adminView.showWhatHappened, false, 'Section A must be hidden for Admin');
  assert.equal(adminView.showWhyItMatters, false, 'Section B must be hidden for Admin');
  assert.equal(adminView.showObservedSourceEvidence, false, 'Section C must be hidden for Admin');
  assert.equal(adminView.showAuthorizedAssetContext, false, 'Section D must be hidden for Admin');

  assert.equal(adminView.showAdminIntakeOverview, true, 'Admin intake overview must be shown');
  assert.equal(adminView.showRawSourceJson, true, 'Original Raw Source JSON must remain accessible');
  assert.equal(adminView.showAdminAssignmentControls, true, 'Assignment controls must remain visible');
  assert.equal(adminView.showEventTimeline, true, 'Event Timeline must remain visible');
  assert.equal(adminView.showAiAnalysisOversight, true, 'Read-only AI oversight must remain visible');
  assert.equal(adminView.canRunAiEnrichment, false, 'Admin must not initiate AI enrichment');
});

test('Analyst alert view retains full investigation sections A, B, C, and D plus enrichment', () => {
  const analystView = getAlertInvestigationVisibility(false);

  assert.equal(analystView.showWhatHappened, true, 'Section A must be shown for Analyst');
  assert.equal(analystView.showWhyItMatters, true, 'Section B must be shown for Analyst');
  assert.equal(analystView.showObservedSourceEvidence, true, 'Section C must be shown for Analyst');
  assert.equal(analystView.showAuthorizedAssetContext, true, 'Section D must be shown for Analyst');

  assert.equal(analystView.showAdminIntakeOverview, false, 'Admin intake card must not duplicate Section A/C for Analyst');
  assert.equal(analystView.showAdminAssignmentControls, false, 'Admin assignment controls must stay hidden for Analyst');
  assert.equal(analystView.showRawSourceJson, true, 'Raw JSON must remain visible for Analyst');
  assert.equal(analystView.showEventTimeline, true, 'Event Timeline must remain visible for Analyst');
  assert.equal(analystView.canRunAiEnrichment, true, 'Assigned Analyst must be able to run AI enrichment');
});

test('AlertInvestigationPage wires all four sections A–D and Admin intake card to visibility flags', () => {
  assert.match(pageSource, /visibility\.showAdminIntakeOverview[\s\S]*Original Raw Source JSON/);
  assert.match(pageSource, /visibility\.showWhatHappened[\s\S]*A · What Happened\?/);
  assert.match(pageSource, /visibility\.showWhyItMatters[\s\S]*B · Why It Matters/);
  assert.match(pageSource, /visibility\.showObservedSourceEvidence[\s\S]*C · Observed Source Evidence/);
  assert.match(pageSource, /visibility\.showAuthorizedAssetContext[\s\S]*D · Authorized Asset Context/);
});
