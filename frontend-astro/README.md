# SIDEC Astro

Este frontend usa Astro 7 y la API REST de FastAPI. A1 incluye el inicio y cierre de sesión, el área de trabajo y los componentes compartidos. La portada de Resumen contiene el encabezado mientras se define el contenido en la matriz de paridad.

## Desarrollo local

Usa Node 22 con la última actualización de la rama 22.x. Levanta PostgreSQL y FastAPI con la configuración local del repositorio, sobre una base de desarrollo. Para usar un backend ejecutado fuera de Docker, aplica `alembic upgrade head` desde `backend/` antes de iniciar Uvicorn. El backend necesita una cuenta activa para probar el inicio de sesión.

Desde este directorio, instala las dependencias del lockfile si aún faltan y arranca Astro.

```sh
npm ci
COOKIE_SECURE=false BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

Abre `http://127.0.0.1:4321/login`. Para comprobar el artefacto de producción en local, usa el mismo backend.

```sh
npm run check
npm run build
COOKIE_SECURE=false HOST=127.0.0.1 PORT=4321 npm start
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4321/login
```

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `BACKEND_URL` | URL base de FastAPI, leída en ejecución. El valor por defecto es `http://127.0.0.1:8000` en Node y `http://sidec-backend:8000` en la imagen. |
| `COOKIE_SECURE` | La cookie usa `Secure` y el prefijo `__Host-` por defecto. Usa `false` para desarrollo y pruebas en HTTP. |
| `HOST`, `PORT` | Dirección y puerto del servidor standalone. La imagen usa `0.0.0.0:3000`. |
| `SIDEC_ASTRO_URL` | URL base para Playwright. El valor por defecto es `http://127.0.0.1:4321`. |
| `SIDEC_E2E_USER`, `SIDEC_E2E_PASSWORD` | Credenciales de una cuenta activa de pruebas. Exporta ambos valores antes de ejecutar Playwright. |

El servidor standalone lee el entorno del proceso. Exporta los valores en la terminal o en el entorno del contenedor.

## Pruebas y despliegue

Con el backend y Astro en ejecución, usa una cuenta de pruebas en un entorno aislado.

```sh
npx playwright install --with-deps chromium
npm run test:e2e
```

El informe HTML queda en `playwright-report/`. El workflow ejecuta la suite contra Postgres 16 y FastAPI con datos demo. Al lanzar el workflow manualmente desde `main`, el job de imagen publica el tag del commit en ECR y, si se configuró la GitHub App, envía el cambio a Helm. El probe HTTP usa `GET /login` sin una sesión.

Consulta las decisiones de paridad y seguridad en [DECISIONS.md](DECISIONS.md).
