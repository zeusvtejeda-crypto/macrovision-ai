// Verifica el formato devuelto por TransformInterceptor + AdminService.healthCheck.
// Un HTTP 200 con estado degraded no equivale a una base sana.
import { pathToFileURL } from 'node:url';
export function healthy(body) {
  return body?.success === true && body?.statusCode === 200 &&
    body?.data?.status === 'ok' && body?.data?.services?.database === 'healthy';
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = '';
  try {
    for await (const chunk of process.stdin) {
      input += chunk;
      if (input.length > 100000) throw Error('response too large');
    }
    if (!healthy(JSON.parse(input))) throw Error('unhealthy');
  } catch {
    // No imprimir datos de respuesta, URLs ni posibles detalles internos.
    console.error('No se confirmó una base de datos saludable');
    process.exitCode = 1;
  }
}
