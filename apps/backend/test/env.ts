// Valores ficticios para arrancar AppModule en pruebas. No sustituyen variables ya definidas.
const url = process.env.DATABASE_URL;
if (process.env.NODE_ENV !== 'test' || !url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Las pruebas e2e exigen NODE_ENV=test y una base local');
}
process.env.GOOGLE_CLIENT_ID ||= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'test-google-client-secret';
