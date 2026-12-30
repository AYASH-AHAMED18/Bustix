import { hmacSha256Hex, md5Hex, safeEqual } from '../crypto.util';

describe('crypto.util', () => {
  it('md5Hex computes md5 hex', () => {
    expect(md5Hex('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
  });

  it('hmacSha256Hex matches node crypto', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const nodeCrypto = require('crypto');
    const secret = 's3cret';
    const value = 'order:1:10.00';
    const expected = nodeCrypto.createHmac('sha256', secret).update(value).digest('hex');
    expect(hmacSha256Hex(secret, value)).toBe(expected);
  });

  it('safeEqual compares equal and unequal strings', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
