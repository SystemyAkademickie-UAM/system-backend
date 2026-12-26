import { join, resolve, sep } from 'node:path';

import { GROUP_ATTACHMENT_STORAGE_DIR_NAME } from '../constants/group-attachment-constants';
import { resolveDriveStorageRoot } from '../constants/drive-service-constants';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Absolute attachments root: `<DRIVE_STORAGE_ROOT>/attachments`.
 */
export function resolveGroupAttachmentRoot(): string {
  return resolve(join(resolveDriveStorageRoot(), GROUP_ATTACHMENT_STORAGE_DIR_NAME));
}

/**
 * Disk path for one stored attachment. Built only from database values.
 * Throws when the UUID is invalid or the resolved path leaves the attachments root.
 */
export function resolveGroupAttachmentPath(
  organizationId: number,
  groupId: number,
  storedKey: string,
): string {
  if (!Number.isInteger(organizationId) || organizationId <= 0) {
    throw new Error('Invalid organization id for attachment path');
  }
  if (!Number.isInteger(groupId) || groupId <= 0) {
    throw new Error('Invalid group id for attachment path');
  }
  if (!UUID_V4_REGEX.test(storedKey)) {
    throw new Error('Invalid stored key for attachment path');
  }
  const root = resolveGroupAttachmentRoot();
  const absolutePath = resolve(join(root, String(organizationId), String(groupId), storedKey));
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (absolutePath !== root && !absolutePath.startsWith(rootPrefix)) {
    throw new Error('Attachment path escaped storage root');
  }
  return absolutePath;
}
