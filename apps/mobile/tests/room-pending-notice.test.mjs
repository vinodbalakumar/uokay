import assert from 'node:assert/strict';
import test from 'node:test';
import { newPendingRoomRequestCount } from '../src/room-pending-notice.ts';

test('first server snapshot creates no transient room notice', () => {
  assert.equal(newPendingRoomRequestCount(null, [{ id: 'a', status: 'PENDING' }]), 0);
});

test('only unseen pending requests produce a notice count', () => {
  assert.equal(newPendingRoomRequestCount(new Set(['a']), [
    { id: 'a', status: 'PENDING' },
    { id: 'b', status: 'PENDING' },
    { id: 'c', status: 'ACCEPTED' },
  ]), 1);
});

test('cancelled or accepted existing requests do not look like new arrivals', () => {
  assert.equal(newPendingRoomRequestCount(new Set(['a', 'b']), [
    { id: 'a', status: 'CANCELLED' },
    { id: 'b', status: 'ACCEPTED' },
  ]), 0);
});
