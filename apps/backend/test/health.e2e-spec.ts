import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PassportModule } from '@nestjs/passport';
import { PrismaService } from '../src/database/prisma.service';
import { AdminController } from '../src/modules/admin/admin.controller';
import { AdminService } from '../src/modules/admin/admin.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';

describe('Health HTTP and admin access (isolated PostgreSQL)', () => {
  let app: INestApplication;
  let base: string;
  beforeAll(async () => {
    const url = process.env.DATABASE_URL;
    if (process.env.NODE_ENV !== 'test' || !url || url !== process.env.DATABASE_URL_TEST) {
      throw new Error('An explicitly configured isolated test database is required');
    }
    const db = new URL(url);
    if (!['localhost', '127.0.0.1'].includes(db.hostname) || db.pathname !== '/macrovision_test') {
      throw new Error('Refusing a non-local/non-test database');
    }
    const module = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [AdminController],
      providers: [
        PrismaService, AdminService, JwtStrategy,
        { provide: ConfigService, useValue: new ConfigService({ jwt: { secret: 'isolated-test-only-jwt-secret-32-characters' } }) },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });
  afterAll(async () => { if (app) await app.close(); });
  it('public health validates the real test DB and response envelope', async () => {
    const response = await fetch(base + '/api/v1/admin/health');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ success: true, data: { status: 'ok', services: { database: 'healthy' } } });
  });
  it('does not grant admin metrics to an unauthenticated client', async () => {
    const response = await fetch(base + '/api/v1/admin/metrics');
    expect(response.status).toBe(401);
  });
});
