import {buildAuthKey} from './index';

describe('buildAuthKey', () => {
  it('produces different keys for different sessions on the same host', () => {
    const keyA = buildAuthKey(1, 'example.com');
    const keyB = buildAuthKey(2, 'example.com');

    expect(keyA).not.toBe(keyB);
  });

  it('produces a stable key for the same session and host', () => {
    const keyA = buildAuthKey(1, 'example.com');
    const keyB = buildAuthKey(1, 'example.com');

    expect(keyA).toBe(keyB);
  });

  it('produces different keys for the same session on different hosts', () => {
    const keyA = buildAuthKey(1, 'example.com');
    const keyB = buildAuthKey(1, 'other.com');

    expect(keyA).not.toBe(keyB);
  });
});
