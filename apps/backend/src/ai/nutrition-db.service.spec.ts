import { NutritionDbService } from './nutrition-db.service';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@database/prisma.service';

describe('NutritionDbService — mergeWithDbFood', () => {
  let service: NutritionDbService;

  beforeEach(() => {
    service = new NutritionDbService({ foodItem: { update: jest.fn().mockResolvedValue({}) } } as unknown as PrismaService, new ConfigService());
  });

  describe('60/40 blend logic', () => {
    it('should blend AI and DB values at 60/40 ratio', () => {
      const aiItem = { calories: 200, protein: 10, carbohydrates: 20, fat: 8, portionSizeGrams: 100, fiber: 0 };
      const dbFood = {
        calories: 300,
        protein: 20,
        carbohydrates: 30,
        fat: 12,
      };

      const result = (service as any).mergeWithDbFood(aiItem, dbFood);

      // DB contributes 60%, AI 40%
      // calories: 300 (db) * 0.6 + 200 (ai) * 0.4 = 180 + 80 = 260
      expect(result.adjustedCalories).toBeCloseTo(260, 0);
      expect(result.adjustedProtein).toBeCloseTo(16, 0); // 20*0.6 + 10*0.4
      expect(result.adjustedCarbs).toBeCloseTo(26, 0); // 30*0.6 + 20*0.4
    });

    it('should retain a nonnegative blended result for the signed fixture', () => {
      const aiItem = { calories: -50, protein: -5, carbohydrates: 20, fat: 8, portionSizeGrams: 100, fiber: 0 };
      const dbFood = {
        calories: 200,
        protein: 10,
        carbohydrates: 30,
        fat: 8,
      };

      const result = (service as any).mergeWithDbFood(aiItem, dbFood);
      expect(result.adjustedCalories).toBeGreaterThanOrEqual(0);
      expect(result.adjustedProtein).toBeGreaterThanOrEqual(0);
    });
  });
});
