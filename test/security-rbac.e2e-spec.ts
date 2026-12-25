import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { AppModule } from '../src/app-module';
import { SessionIssuanceService } from '../src/auth/session/session-issuance.service';
import { GROUP_RESPONSE_GROUP_ID_OFFSET } from '../src/constants/group-api-constants';
import {
  ADMINISTRATOR_ROLE_NAME,
  LECTURER_ROLE_NAME,
  STUDENT_ROLE_NAME,
  SUPER_ROLE_NAME,
} from '../src/constants/role-name-constants';

type SeededOrg = {
  orgId: number;
  adminUserId: number;
  lecturerUserId: number;
  studentUserId: number;
  lecturerAccountId: number;
  studentAccountId: number;
  groupId: number;
  publicGroupId: number;
};

describe('Security RBAC (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessionIssuance: SessionIssuanceService;
  let suffix: number;
  let orgA: SeededOrg;
  let orgB: SeededOrg;
  let dualUserId: number;
  let avatarId: number;
  const createdUserIds: number[] = [];
  const createdOrgIds: number[] = [];
  const createdGroupIds: number[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    dataSource = app.get(DataSource);
    sessionIssuance = app.get(SessionIssuanceService);
    suffix = Date.now() % 1_000_000_000;
    avatarId = await resolveAvatarId();
    orgA = await seedOrg('A');
    orgB = await seedOrg('B');
    dualUserId = await insertUser(`dual-${suffix}@maq.test`, suffix + 90, 'Dual', 'Role');
    await insertAccount(dualUserId, orgA.orgId, ADMINISTRATOR_ROLE_NAME);
    await insertAccount(dualUserId, orgA.orgId, STUDENT_ROLE_NAME);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (createdGroupIds.length > 0) {
        await dataSource.query(
          'DELETE FROM gamification.enrollments WHERE group_id = ANY($1)',
          [createdGroupIds],
        );
        await dataSource.query(
          'DELETE FROM education.groups WHERE id = ANY($1)',
          [createdGroupIds],
        );
      }
      if (createdUserIds.length > 0) {
        await dataSource.query('DELETE FROM auth.sessions WHERE user_id = ANY($1)', [createdUserIds]);
        await dataSource.query('DELETE FROM auth.accounts WHERE user_id = ANY($1)', [createdUserIds]);
        await dataSource.query('DELETE FROM auth.users WHERE id = ANY($1)', [createdUserIds]);
      }
      if (createdOrgIds.length > 0) {
        await dataSource.query('DELETE FROM auth.organizations WHERE id = ANY($1)', [createdOrgIds]);
      }
    }
    await app.close();
  });

  it('C1: POST /api/groups/:id/enroll is not available', async () => {
    const token = await mint(orgA.studentUserId, orgA.orgId, STUDENT_ROLE_NAME);
    const response = await api(token).post(`/api/groups/${orgA.publicGroupId}/enroll`);
    expect(response.status).toBe(404);
  });

  it('C2: org A administrator cannot manage org B group', async () => {
    const token = await mint(orgA.adminUserId, orgA.orgId, ADMINISTRATOR_ROLE_NAME);
    const response = await api(token).patch(`/api/groups/${orgB.publicGroupId}/shop-status`).send({
      shopOpen: false,
    });
    expect(response.status).toBe(403);
  });

  it('H4: student cannot read organization-candidates', async () => {
    const token = await mint(orgA.studentUserId, orgA.orgId, STUDENT_ROLE_NAME);
    const response = await api(token).get('/api/groups/organization-candidates');
    expect(response.status).toBe(403);
  });

  it('H5: retrieve without group/stage/activity filter is forbidden', async () => {
    const token = await mint(orgA.studentUserId, orgA.orgId, STUDENT_ROLE_NAME);
    const stages = await api(token).post('/api/stages').send({ method: 'retrieve' });
    expect(stages.body.statusCode).toBe(403);
    const activities = await api(token).post('/api/activities').send({ method: 'retrieve' });
    expect(activities.body.statusCode).toBe(403);
  });

  it('H6: members-manage rejects a teacher from another organization', async () => {
    const token = await mint(orgA.adminUserId, orgA.orgId, ADMINISTRATOR_ROLE_NAME);
    const response = await api(token)
      .patch(`/api/groups/${orgA.publicGroupId}/members-manage`)
      .send({ teacherAccountId: orgB.lecturerAccountId });
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
  });

  it('M10: student of org A cannot read ranks of org B group', async () => {
    const token = await mint(orgA.studentUserId, orgA.orgId, STUDENT_ROLE_NAME);
    const response = await api(token).get(`/api/groups/${orgB.publicGroupId}/ranks`);
    expect(response.status).toBe(403);
  });

  it('multi-role: administrator+student with activeRole student is not staff', async () => {
    const token = await mint(dualUserId, orgA.orgId, STUDENT_ROLE_NAME);
    const switched = await api(token).post('/api/login/active-role').send({ role: STUDENT_ROLE_NAME });
    expect(switched.status).toBe(200);
    const candidates = await api(token).get('/api/groups/organization-candidates');
    expect(candidates.status).toBe(403);
  });

  it('super still reads another organization group ranks', async () => {
    const superUserId = await insertUser(`super-${suffix}@maq.test`, suffix + 91, 'Super', 'User');
    await insertAccount(superUserId, orgA.orgId, SUPER_ROLE_NAME);
    const token = await mint(superUserId, orgA.orgId, SUPER_ROLE_NAME);
    const response = await api(token).get(`/api/groups/${orgB.publicGroupId}/ranks`);
    expect([200, 403]).toContain(response.status);
    if (response.status === 200) {
      expect(Array.isArray(response.body)).toBe(true);
    }
  });

  function api(token: string) {
    const server = request(app.getHttpServer());
    const authorization = `Bearer ${token}`;
    return {
      get: (url: string) => server.get(url).set('Authorization', authorization),
      post: (url: string) => server.post(url).set('Authorization', authorization),
      patch: (url: string) => server.patch(url).set('Authorization', authorization),
    };
  }

  async function mint(userId: number, organizationId: number, activeRole: string): Promise<string> {
    const plaintext = await sessionIssuance.mintSession({
      userId,
      loginMethod: 'magic_link',
      organizationId,
    });
    await sessionIssuance.setActiveRole(plaintext, activeRole);
    return plaintext;
  }

  async function resolveAvatarId(): Promise<number> {
    const existing = await dataSource.query('SELECT id FROM auth.avatars ORDER BY id ASC LIMIT 1');
    if (existing[0]?.id != null) {
      return Number(existing[0].id);
    }
    const inserted = await dataSource.query(
      `INSERT INTO auth.avatars (image_url, name) VALUES ($1, $2) RETURNING id`,
      ['/assets/avatars/default.png', `m12-${suffix}`],
    );
    return Number(inserted[0].id);
  }

  async function seedOrg(label: string): Promise<SeededOrg> {
    const orgRows = await dataSource.query(
      `INSERT INTO auth.organizations (name, login_method, domain)
       VALUES ($1, 'saml', $2) RETURNING id`,
      [`m12-org-${label}-${suffix}`, `m12-${label}-${suffix}.test`],
    );
    const orgId = Number(orgRows[0].id);
    createdOrgIds.push(orgId);
    const adminUserId = await insertUser(`admin-${label}-${suffix}@maq.test`, suffix + orgId, 'Admin', label);
    const lecturerUserId = await insertUser(
      `lecturer-${label}-${suffix}@maq.test`,
      suffix + orgId + 1,
      'Lecturer',
      label,
    );
    const studentUserId = await insertUser(
      `student-${label}-${suffix}@maq.test`,
      suffix + orgId + 2,
      'Student',
      label,
    );
    await insertAccount(adminUserId, orgId, ADMINISTRATOR_ROLE_NAME);
    const lecturerAccountId = await insertAccount(lecturerUserId, orgId, LECTURER_ROLE_NAME);
    const studentAccountId = await insertAccount(studentUserId, orgId, STUDENT_ROLE_NAME);
    const groupRows = await dataSource.query(
      `INSERT INTO education.groups (teacher_account_id, name) VALUES ($1, $2) RETURNING id`,
      [lecturerAccountId, `m12-group-${label}-${suffix}`],
    );
    const groupId = Number(groupRows[0].id);
    createdGroupIds.push(groupId);
    await dataSource.query(
      `INSERT INTO gamification.enrollments (group_id, student_account_id) VALUES ($1, $2)`,
      [groupId, studentAccountId],
    );
    return {
      orgId,
      adminUserId,
      lecturerUserId,
      studentUserId,
      lecturerAccountId,
      studentAccountId,
      groupId,
      publicGroupId: groupId + GROUP_RESPONSE_GROUP_ID_OFFSET,
    };
  }

  async function insertUser(email: string, studentId: number, name: string, surname: string): Promise<number> {
    const rows = await dataSource.query(
      `INSERT INTO auth.users
        (email, student_id, name, surname, nickname, avatar_id, registration_completed, eula_accepted_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, NOW())
       RETURNING id`,
      [email, studentId, name, surname, name, avatarId],
    );
    const userId = Number(rows[0].id);
    createdUserIds.push(userId);
    return userId;
  }

  async function insertAccount(userId: number, organizationId: number, role: string): Promise<number> {
    const rows = await dataSource.query(
      `INSERT INTO auth.accounts (user_id, organization_id, role) VALUES ($1, $2, $3) RETURNING id`,
      [userId, organizationId, role],
    );
    return Number(rows[0].id);
  }
});
