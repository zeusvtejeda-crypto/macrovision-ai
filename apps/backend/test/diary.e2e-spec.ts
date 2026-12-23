import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { PrismaService } from 'src/database/prisma.service';
import { createTestApp } from './create-app';

describe('Diary (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let accessToken: string;
  let userId: string;

  const testUser = {
    email: `diary_test_${Date.now()}@macrovision.ai`,
    password: 'Test1234!',
    name: 'Diary Tester',
  };

  beforeAll(async () => {
    app = await createTestApp();

    prisma = app.get(PrismaService);

    // Register + login
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send(testUser);

    accessToken = res.body.data.tokens.accessToken;
    userId = res.body.data.user.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUser.email } });
    await app.close();
  });

  describe('GET /api/v1/diary/daily', () => {
    it('should return today diary (empty on new user)', async () => {
      const today = new Date().toISOString().split('T')[0];
      const res = await request(app.getHttpServer())
        .get(`/api/v1/diary/daily?date=${today}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toBeDefined();
    });

    it('should require authentication', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/diary/daily')
        .expect(401);
    });
  });
});
