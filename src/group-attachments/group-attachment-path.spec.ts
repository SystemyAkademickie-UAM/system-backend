import { join } from 'node:path';

import { resolveGroupAttachmentPath, resolveGroupAttachmentRoot } from './group-attachment-path';

describe('resolveGroupAttachmentPath', () => {
  it('builds a path under the attachments root from database values', () => {
    const storedKey = '3f0c0c0c-0000-4000-8000-000000000001';
    expect(resolveGroupAttachmentPath(7, 12, storedKey)).toBe(
      join(resolveGroupAttachmentRoot(), '7', '12', storedKey),
    );
  });

  it('rejects a stored key that is not a UUID', () => {
    expect(() => resolveGroupAttachmentPath(7, 12, '../etc/passwd')).toThrow();
  });
});
