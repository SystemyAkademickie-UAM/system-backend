import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { DeleteStudentProfileBioDto } from './dto/delete-student-profile-bio.dto';
import { UpsertStudentProfileBioDto } from './dto/upsert-student-profile-bio.dto';
import {
  type StudentProfileBioResponse,
  type StudentProfileResponseBody,
  StudentProfileService,
} from './student-profile-service';

/**
 * Group-scoped student profile endpoints (`/api/groups/:groupId/student-profile`).
 */
@ApiTags('Student profile')
@Controller('groups')
export class StudentProfileController {
  constructor(private readonly studentProfileService: StudentProfileService) {}

  /**
   * Retrieves the student profile scoped to a specific group.
   * Based on Nikita's PR feedback: Profile depends on the group enrollment, not just the index number.
   */
  @Get(':groupId/student-profile')
  @ApiOperation({ summary: 'Retrieve the student profile scoped to a specific group' })
  getProfile(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Query('studentAccountId') studentAccountId: string | undefined,
    @Req() req: Request): Promise<StudentProfileResponseBody | { error: string }> {
    const parsed = studentAccountId ? parseInt(studentAccountId, 10) : undefined;
    return this.studentProfileService.getStudentProfile(
      req,
      groupId,
      parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined);
  }

  /**
   * Creates or replaces the authenticated student's bio for the given group.
   * PUT /groups/:groupId/student-profile/bio
   */
  @Put(':groupId/student-profile/bio')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create or replace the authenticated student bio for this group' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Updated bio value (string or null)' })
  upsertBio(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Req() req: Request,
    @Body() dto: UpsertStudentProfileBioDto): Promise<StudentProfileBioResponse> {
    return this.studentProfileService.upsertOwnBio(req, groupId, dto);
  }

  /**
   * Updates (or clears via `null`/blank string) the authenticated student's bio for the given group.
   * PATCH /groups/:groupId/student-profile/bio
   */
  @Patch(':groupId/student-profile/bio')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update or clear the authenticated student bio for this group' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Updated bio value (string or null)' })
  patchBio(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Req() req: Request,
    @Body() dto: UpsertStudentProfileBioDto): Promise<StudentProfileBioResponse> {
    return this.studentProfileService.upsertOwnBio(req, groupId, dto);
  }

  /**
   * Deletes (clears to `null`) the authenticated student's bio for the given group.
   * DELETE /groups/:groupId/student-profile/bio
   */
  @Delete(':groupId/student-profile/bio')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete the authenticated student bio for this group' })
  @ApiResponse({ status: HttpStatus.OK, description: 'Cleared bio (`{ "bio": null }`)' })
  deleteBio(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Req() req: Request,
    @Body() body?: DeleteStudentProfileBioDto): Promise<StudentProfileBioResponse> {
    return this.studentProfileService.deleteOwnBio(req, groupId, body?.auth);
  }
}
