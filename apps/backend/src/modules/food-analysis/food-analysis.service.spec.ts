import { Test, TestingModule } from '@nestjs/testing';
import { FoodAnalysisService } from './food-analysis.service';
import { PrismaService } from '../../database/prisma.service';
import { OpenAiService } from '../../ai/openai.service';
import { GeminiService } from '../../ai/gemini.service';
import { NutritionDbService } from '../../ai/nutrition-db.service';
import { S3Service } from './providers/s3.service';
import { UsersService } from '../users/users.service';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException } from '@nestjs/common';

// ─── Mocks ───────────────────────────────────────────────────────────────────

const mockPrisma = {
  foodAnalysis: {
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
  },
  diaryEntry: {
    upsert: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
  },
};

const mockOpenAi = {
  analyzeImage: jest.fn(),
};

const mockGemini = {
  analyzeImage: jest.fn(),
};

const mockNutritionDb = {
  enrichItems: jest.fn(),
};

const mockS3 = {
  uploadFoodImage: jest.fn(),
  getBase64: jest.fn(),
};

const mockConfig = {
  get: jest.fn((key: string, fallback?: string) => {
    if (key === 'plans.freeAnalysesPerDay') return 3;
    return fallback;
  }),
};

// ─── Fixtures ────────────────────────────────────────────────────────────────

const mockAiResult = {
  mealName: 'Ensalada César',
  mealDescription: 'Ensalada con lechuga, crutones y aderezo',
  cookingMethod: 'raw',
  cuisineType: 'americana',
  confidenceScore: 0.92,
  items: [
    {
      detectedName: 'Caesar Salad',
      detectedNameEs: 'Ensalada César',
      portionSize: 250,
      portionUnit: 'g',
      portionDisplay: '1 plato (250g)',
      calories: 280,
      protein: 12,
      carbohydrates: 15,
      fat: 20,
      fiber: 3,
      confidenceScore: 0.92,
      alternativeNames: [],
      isMainIngredient: true,
    },
  ],
};

const mockPendingAnalysis = {
  id: 'analysis-uuid-1',
  userId: 'user-uuid-1',
  status: 'PENDING',
  imageUrl: 'https://s3.example.com/food.jpg',
};

describe('FoodAnalysisService', () => {
  let service: FoodAnalysisService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FoodAnalysisService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: OpenAiService, useValue: mockOpenAi },
        { provide: GeminiService, useValue: mockGemini },
        { provide: NutritionDbService, useValue: mockNutritionDb },
        { provide: S3Service, useValue: mockS3 },
        { provide: UsersService, useValue: { updateStreak: jest.fn().mockResolvedValue(undefined) } },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<FoodAnalysisService>(FoodAnalysisService);
  });

  // ─── Daily limit ───────────────────────────────────────────────────────────

  describe('checkAnalysisLimit', () => {
    it('should allow analysis when under free limit', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        subscriptionStatus: 'FREE',
      });
      mockPrisma.foodAnalysis.count.mockResolvedValue(2); // 2 of 3 used

      await expect(
        (service as any).checkAnalysisLimit('user-uuid-1', 'FREE'),
      ).resolves.toBeUndefined();
    });

    it('should throw ForbiddenException when free limit reached', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        subscriptionStatus: 'FREE',
      });
      mockPrisma.foodAnalysis.count.mockResolvedValue(3); // 3 of 3 used

      await expect(
        (service as any).checkAnalysisLimit('user-uuid-1', 'FREE'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow unlimited analyses for ACTIVE subscribers', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        subscriptionStatus: 'ACTIVE',
      });
      mockPrisma.foodAnalysis.count.mockResolvedValue(99);

      await expect(
        (service as any).checkAnalysisLimit('user-uuid-1', 'ACTIVE'),
      ).resolves.toBeUndefined();
      expect(mockPrisma.foodAnalysis.count).not.toHaveBeenCalled();
    });
  });

  // ─── AI Pipeline ──────────────────────────────────────────────────────────

  describe('runAiAnalysis', () => {
    it('should use OpenAI as primary AI', async () => {
      mockOpenAi.analyzeImage.mockResolvedValue(mockAiResult);

      const result = await (service as any).runAiAnalysis('https://s3.example.com/food.jpg');

      expect(mockOpenAi.analyzeImage).toHaveBeenCalledTimes(1);
      expect(mockGemini.analyzeImage).not.toHaveBeenCalled();
      expect(result).toMatchObject({ ...mockAiResult, aiProvider: 'openai' });
    });

    it('should fall back to Gemini if OpenAI fails', async () => {
      mockOpenAi.analyzeImage.mockRejectedValue(new Error('OpenAI timeout'));
      mockGemini.analyzeImage.mockResolvedValue(mockAiResult);

      const result = await (service as any).runAiAnalysis('https://s3.example.com/food.jpg');

      expect(mockOpenAi.analyzeImage).toHaveBeenCalledTimes(1);
      expect(mockGemini.analyzeImage).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ ...mockAiResult, aiProvider: 'gemini' });
    });

    it('should throw if both AI providers fail', async () => {
      mockOpenAi.analyzeImage.mockRejectedValue(new Error('OpenAI error'));
      mockGemini.analyzeImage.mockRejectedValue(new Error('Gemini error'));

      await expect(
        (service as any).runAiAnalysis('https://s3.example.com/food.jpg'),
      ).rejects.toThrow();
    });
  });

  describe('total calculation in analyzeImage', () => {
    const run = async (items: Array<Record<string, unknown>>) => {
      mockS3.uploadFoodImage.mockResolvedValue({ imageUrl: 'https://example.invalid/fixture.jpg', thumbnailUrl: '', imagePath: 'fixture' });
      mockS3.getBase64.mockResolvedValue('fixture');
      mockPrisma.foodAnalysis.create.mockResolvedValue(mockPendingAnalysis);
      mockPrisma.foodAnalysis.update.mockImplementation(async ({ data }) => data);
      mockOpenAi.analyzeImage.mockResolvedValue(mockAiResult);
      mockNutritionDb.enrichItems.mockResolvedValue(items);
      return service.analyzeImage('user-uuid-1', Buffer.from('fixture'), 'image/jpeg', {}, 'ACTIVE');
    };
    it('sums adjusted data and persists all items', async () => {
      const base = { name: 'fixture', nameEs: 'fixture', portionSizeGrams: 100, portionDisplay: 'fixture', confidenceScore: 0.9, dbVerified: true };
      await run([
        { ...base, adjustedCalories: 300, adjustedProtein: 20, adjustedCarbs: 30, adjustedFat: 10, adjustedFiber: 5 },
        { ...base, adjustedCalories: 200, adjustedProtein: 10, adjustedCarbs: 25, adjustedFat: 8, adjustedFiber: 2 },
      ]);
      expect(mockPrisma.foodAnalysis.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED', totalCalories: 500, totalProtein: 30, totalCarbs: 55, totalFat: 18, totalFiber: 7 }),
      }));
    });
    it('persists zero totals for an empty item list', async () => {
      await run([]);
      expect(mockPrisma.foodAnalysis.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, totalFiber: 0 }),
      }));
    });
  });
});
