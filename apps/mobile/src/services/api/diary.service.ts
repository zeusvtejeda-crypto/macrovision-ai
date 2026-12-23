import { apiClient } from './client';

export const diaryService = {
  async getDailyDiary(date: string): Promise<any> {
    const res = await apiClient.get(`/api/v1/diary?date=${date}`);
    return res.data.data;
  },

  async addFoodEntry(data: {
    foodId: string;
    grams: number;
    mealType: string;
    date?: string;
  }): Promise<any> {
    const today = new Date();
    const date = data.date ?? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const res = await apiClient.post('/api/v1/diary', {
      date,
      mealType: data.mealType,
      foods: [{ foodItemId: data.foodId, portionSize: data.grams }],
    });
    return res.data.data;
  },

  async deleteEntry(entryId: string): Promise<void> {
    await apiClient.delete(`/api/v1/diary/${entryId}`);
  },

  async updateEntry(entryId: string, data: { mealName?: string; notes?: string }): Promise<any> {
    const res = await apiClient.patch(`/api/v1/diary/${entryId}`, data);
    return res.data.data;
  },
};
