import type { Request } from 'express';

import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../constants/group-api-constants';
import { StudentProfileController } from './student-profile-controller';
import type { StudentProfileService } from './student-profile-service';

const PUBLIC_GROUP_ID = GROUP_RESPONSE_GROUP_ID_OFFSET + 7;

describe('StudentProfileController', () => {
  let controller: StudentProfileController;
  let studentProfileService: {
    getStudentProfile: jest.Mock;
    upsertOwnBio: jest.Mock;
    deleteOwnBio: jest.Mock;
  };
  const mockRequest = {} as Request;

  beforeEach(() => {
    studentProfileService = {
      getStudentProfile: jest.fn().mockResolvedValue({ studentAccountId: 42, groupId: PUBLIC_GROUP_ID, bio: 'Bio' }),
      upsertOwnBio: jest.fn().mockResolvedValue({ bio: 'Nowe bio' }),
      deleteOwnBio: jest.fn().mockResolvedValue({ bio: null }),
    };
    controller = new StudentProfileController(studentProfileService as unknown as StudentProfileService);
  });

  it('delegates GET /student-profile with parsed optional studentAccountId', async () => {
    await controller.getProfile(PUBLIC_GROUP_ID, '42', mockRequest);
    expect(studentProfileService.getStudentProfile).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, 42);
    await controller.getProfile(PUBLIC_GROUP_ID, undefined, mockRequest);
    expect(studentProfileService.getStudentProfile).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, undefined);
  });

  it('delegates PUT and PATCH /student-profile/bio to upsertOwnBio', async () => {
    const inputDto = { bio: 'Nowe bio' };
    const actualPut = await controller.upsertBio(PUBLIC_GROUP_ID, mockRequest, inputDto);
    expect(studentProfileService.upsertOwnBio).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, inputDto);
    expect(actualPut).toEqual({ bio: 'Nowe bio' });
    const actualPatch = await controller.patchBio(PUBLIC_GROUP_ID, mockRequest, { bio: null });
    expect(studentProfileService.upsertOwnBio).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, { bio: null });
    expect(actualPatch).toEqual({ bio: 'Nowe bio' });
  });

  it('delegates DELETE /student-profile/bio to deleteOwnBio', async () => {
    const actual = await controller.deleteBio(PUBLIC_GROUP_ID, mockRequest, { auth: 'tok' });
    expect(studentProfileService.deleteOwnBio).toHaveBeenCalledWith(mockRequest, PUBLIC_GROUP_ID, 'tok');
    expect(actual).toEqual({ bio: null });
  });
});
