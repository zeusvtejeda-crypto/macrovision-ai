# MacroVision AI · reparación de preparación de despliegues
Fecha: 22-12-2026 (California). Rama original y datos intactos.

## Hallazgos comprobados por código
- El workflow de staging consultaba `/api/v1/health`, pero el controlador actual usa `/api/v1/admin/health`. También devuelve HTTP 200 con estado degraded cuando la base no responde; verificar únicamente curl -f podía dar una falsa señal.
- El CI utilizaba un URL PostgreSQL con el esquema Prisma por defecto, que es SQLite. Existe un esquema PostgreSQL separado en `apps/backend/prisma/prod/schema.prisma`.
- El Dockerfile espera contexto del repositorio raíz (`COPY apps/backend/...`), no solo `apps/backend`.
- La implementación de producción solo imprimía un marcador de AWS ECS. La selección manual de entorno no gobernaba correctamente los trabajos anteriores. La expresión Slack tenía comillas dobles dentro de la expresión de GitHub.
- Los últimos despliegues registrados fallaron sin jobs accesibles; no se puede afirmar que estos sean todas las causas de dichos fallos.

## Cambios
- CI selecciona explícitamente Prisma PostgreSQL, configura URLs de prueba separadas y ajusta contexto del Dockerfile; no sustituye versiones ni datos.
- Despliegue ahora es manual: staging exige confirmación de entorno independiente, main, token exclusivo y proyecto/URL de staging. Migraciones de staging opcionales; requiere respaldo probado previo. Los tags y pushes ya no disparan el flujo de despliegue cuando se integre este cambio.
- Smoke test verifica el JSON de la ruta real y salud de la base; no imprime respuesta ni claves. El hecho de que la salud esté bien no demuestra que un nuevo commit esté activo. Revisar versión de despliegue Railway por separado.
- Si alguien elige producción, el workflow falla honestamente en lugar de indicar despliegue cuando solo había un echo. No se agrega despliegue real AWS/ECS.

Antes de aprobar el cambio: validar proyecto y entorno Railway, DB de staging separada, respaldo y secretos en el entorno GitHub; confirmar configuración de servicios, permisos de entorno y URL. No pegar secretos en el chat. No ejecutar migraciones ni deploy de producción; el modo standalone y funcionalidades de usuario no fueron modificados. La clave Gemini que el modo standalone almacena en el navegador merece una revisión con un gateway servidor; no quitar ese modo hasta tener alternativa probada.

Validación local: parseo de YAML, pruebas unitarias de la salud con fixtures y validación estática. No hay prueba real de Railway, DB ni compilación completa de las apps en este turno. Aún se debe comprobar que el Dockerfile y las dependencias de la app compilen, resolver cualquier error de ESLint/TypeScript y ejecutar CI completo. No marcar producción como reparada.

## CI de este PR (23-12 UTC)
El primer run pasó la prueba nueva de salud pero falló en npm ci (EUSAGE): lockfile no sincronizado. Se regeneró solamente el lockfile con npm 10.9.4, sin scripts; cambian tres versiones exactamente señaladas por CI (eslint-config-next 14.2.16→14.2.35, @next/eslint-plugin-next 14.2.16→14.2.35, brace-expansion 2.1.1→2.1.8), sin añadir/eliminar entradas (2140 antes/después). El dry-run de npm ci con npm 10.8.2 (versión del runner original), sin scripts, pasó. Aún no es prueba de instalación de paquetes, compilación ni despliegue.

## Siguiente bloqueo CI (run 51273621700)
Instalación real npm ci, checker de salud y auditoría de seguridad pasaron en GitHub. Lint Backend falló por configuración ESLint 9 inexistente; los trabajos dependientes no se ejecutaron. Se añadió configuración flat explícita para TypeScript/TSX con parser y plugin 8.61.0, reglas de errores estructurales y advertencias de bindings sin usar. Lint no modifica fuentes; se conserva el type-check separado. Se regeneró el lockfile con npm 10.8.2, dry-run npm ci y node --check pasaron. La validación efectiva depende de CI; no se declara que lint o compilación estén verdes hasta verificar el run nuevo.

## Cierre local OpenCode (23-12-2026 UTC)
- Se conservaron los commits b8c92a4 y b09afac de la rama; no se hizo force-push ni se tocaron datos, producción, Railway, Neon ni credenciales.
- Pin exacto `nativewind@4.0.36` (antes `^4.0.36` resolvía 4.2.5, que arrastraba `react-native-worklets/plugin` incompatible con Reanimated 3.10.1 y anulaba los tipos `className`). Lockfile actualizado.
- Pruebas móviles: `NODE_PATH=./node_modules:../../node_modules`, alias de `react` al árbol de la app para evitar dos copias de React en Jest, y build de shared-types por nombre de paquete (`@macrovision/shared-types`) desde el workspace anidado.
- Corregido `CameraScreen`: el indicador de plan gratuito consultaba `user.subscription` inexistente; ahora evalúa `subscriptionStatus`/rol como el guard del backend.
- `AnalysisResultScreen`: no envía `mealType` nulo al diario; muestra aviso y pide reintentar/seleccionar comida.
- `NutritionDbService.mergeWithDbFood`: clamp de valores negativos a 0 antes de promediar (coherente con la prueba de sanidad existente).
- `format.test`: fechas base construidas en hora local para que la prueba de `addDays` no dependa de zona horaria (CI UTC vs Mac UTC-8).
- `tdee.calculator.spec`: expectativas de TDEE ajustadas al redondeo entero ya existente; no se cambió la fórmula ni ninguna regla nutricional.
- Evidencia local (npm ci limpio con lockfile actualizado): backend `tsc --noEmit` OK, mobile `tsc --noEmit` OK, lint backend/mobile OK, shared-types build OK, backend unit 32/32, mobile 28/28, checker de salud 2/2. No se ejecutó staging, Docker build, migración ni deploy; CI remoto debe confirmar.
- CI e2e: se añadió `@types/supertest` y credenciales dummy de Google OAuth **solo** en el job de pruebas aisladas para instanciar `GoogleStrategy`; no son secretos reales ni se usan contra servicios externos. No se modificó producción ni OAuth real.
- E2E auth/diary: los tests montaban `AppModule` sin el `TransformInterceptor` global de `main.ts`, por lo que leían respuestas sin el sobre `{success,data}`; se añadió el interceptor real a ambos setups (no se relajaron aserciones). Queda por confirmar CI y comportamiento con Redis/DB de staging.
- E2E restantes corregidos con causa raíz: (1) JWT de acceso/refresh ahora llevan `jti` aleatorio; antes dos emisiones en el mismo segundo producían el mismo refresh token (colisión única y fallo de rotación/revocación). (2) `GET /api/v1/diary?date=` disponible como alias de `/diary/daily` y servicio móvil alineado a las rutas/DTO reales (`POST /diary`, `DELETE/PATCH /diary/:id`). (3) Prueba de logout envía `refreshToken` y espera `204` (contrato actual del controlador). Probado localmente en PostgreSQL `macrovision_test` aislado: migración + 16/16 e2e (auth, diary, health), 32/32 unit backend, 28/28 mobile, `tsc` y lint OK. No se tocó la base de producción.
