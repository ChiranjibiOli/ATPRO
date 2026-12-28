import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Check the actual Android output, including transitive imports.
const titles = { farmer: 'My harvest', driver: 'Pickup board', admin: 'Network overview' };
const roles = Object.keys(titles);
for (const role of roles) {
  const output = resolve(role, 'dist');
  const manifest = JSON.parse(readFileSync(resolve(output, 'metadata.json'), 'utf8'));
  const bundle = readFileSync(resolve(output, manifest.fileMetadata.android.bundle));
  for (const target of roles) {
    assert.equal(bundle.includes(titles[target]), target === role, role + ' dashboard boundary');
    assert.equal(
      bundle.includes('/api/' + target + '/'),
      target === role,
      role + ' must include only its own API calls',
    );
  }
  for (const endpoint of ['/api/admin/users', '/api/admin/reviews']) {
    assert.equal(bundle.includes(endpoint), role === 'admin', role + ' account management boundary');
  }
  assert.ok(!bundle.includes('/api/admin/test-data/reset'), role + ' must exclude the old reset action');
  assert.equal(bundle.includes('Your driver code'), role === 'driver', role + ' driving assignments');
  assert.equal(bundle.includes('/api/auth/register'), role !== 'admin', role + ' registration boundary');
  assert.equal(bundle.includes('/api/driver/pools'), role === 'driver', role + ' route recommendations');
  assert.equal(bundle.includes('/api/driver/requests/nearby'), role === 'driver', role + ' pickup discovery');
  assert.equal(bundle.includes('Submit documents'), role !== 'admin', role + ' document submission');
  assert.ok(bundle.includes('/api/auth/login'), role + ' must include sign-in');
  console.log('Verified Android bundle for ATPRO ' + role);
}
