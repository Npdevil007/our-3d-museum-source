import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TERMS_VERSION, publishConsentError } from '../supabase/functions/museum/publish-consent.ts';

const valid = { termsAccepted: true, confirmed: true, termsVersion: TERMS_VERSION };

test('only explicit acceptance of both confirmations with the current terms version succeeds', () => {
  assert.equal(publishConsentError(valid), null);
  for (const value of [undefined, null, false, 1, 'true', {}]) {
    assert.ok(publishConsentError({ ...valid, termsAccepted: value }));
    assert.ok(publishConsentError({ ...valid, confirmed: value }));
  }
  assert.ok(publishConsentError({ confirmed: true }));
  for (const version of [undefined, null, '2026-12-23', 20261224]) {
    assert.ok(publishConsentError({ ...valid, termsVersion: version }));
  }
});

test('client and terms page declare the same version and both inputs are required', () => {
  const editor = readFileSync(new URL('../edit.html', import.meta.url), 'utf8');
  const terms = readFileSync(new URL('../terms.html', import.meta.url), 'utf8');
  assert.ok(editor.includes(`data-terms-version="${TERMS_VERSION}"`));
  assert.ok(terms.includes(`datetime="${TERMS_VERSION}"`));
  for (const name of ['termsAccepted', 'confirmed']) {
    assert.match(editor, new RegExp(`<input name="${name}" type="checkbox" required`));
    assert.doesNotMatch(editor, new RegExp(`<input name="${name}"[^>]*\\bchecked\\b`));
  }
  assert.match(editor, /<button type="submit" disabled>Publish museum<\/button>/);
});
