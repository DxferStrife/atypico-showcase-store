# Atypico Studio — E-Commerce Editorial + Asesor IA & Despliegue en la Nube

Aplicación web e-commerce de ropa urbana de alto gramaje (**Atypico Studio**) construida con **React + TypeScript + Vite**, equipada con un **Asesor de Outfit y Tallaje con Inteligencia Artificial** conectado a **Google AI Studio (Gemini)** mediante un backend Node.js dedicado y un motor simulador estructurado (Mock) para hosting estático, validado y desplegado automáticamente hacia **Amazon S3** mediante **GitHub Actions**.

---

## 1. Instalación

### Requisitos previos
- **Node.js 20 LTS** o superior (recomendado Node.js 22 LTS).
- **npm** (incluido con Node.js) y/o **pnpm** (`corepack enable` o `npm install -g pnpm`).
- **Git** para clonar el repositorio.

### Ejecutar el Frontend en local
```bash
# 1. Clonar el repositorio
git clone https://github.com/DxferStrife/atypico-showcase-store.git
cd atypico-showcase-store

# 2. Instalar dependencias (con pnpm o npm)
pnpm install
# o alternativamente: npm install

# 3. Levantar el servidor de desarrollo en http://localhost:5173
pnpm run dev

# 4. Validar linter y generar compilación de producción en dist/
pnpm run lint
pnpm run build
```

### Ejecutar el Backend de IA (Google AI Studio) en una segunda terminal
```bash
cd backend
npm install
# En Windows PowerShell:
Copy-Item .env.example .env
# En Linux / macOS:
# cp .env.example .env

# Editar backend/.env con tu clave GEMINI_API_KEY y ejecutar:
npm run dev
```
> En desarrollo local, `vite.config.ts` redirige automáticamente las peticiones `/api` hacia `http://localhost:3001`.

---

## 2. Configuración pública

El frontend utiliza únicamente variables públicas prefijadas con `VITE_` definidas en [`.env.example`](.env.example). **Ninguna clave privada ni token de API se almacena en el código fuente, en el repositorio ni dentro de la compilación `dist/`.**

| Variable | Ubicación | Valor por defecto | Propósito |
| :--- | :--- | :--- | :--- |
| `VITE_AI_MODE` | Frontend (`.env.example`) | `auto` | Controla el modo del asesor (`auto`: intenta API y respalda con Mock; `mock`: simulador local estructurado; `api`: exige respuesta exclusiva del backend). |
| `VITE_AI_API_URL` | Frontend (`.env.example`) | *(vacío)* | URL pública HTTPS de un backend externo si se despliega por separado. En desarrollo local usa el proxy `/api` de Vite. |
| `GEMINI_API_KEY` | **Solo Backend** (`backend/.env`, ignorado por Git) | *(secreto)* | Clave privada de Google AI Studio. Nunca debe colocarse en `src/` ni en `VITE_*`. |
| `GEMINI_MODEL` | **Solo Backend** (`backend/.env`) | `gemini-2.5-flash` | Modelo generativo de Gemini utilizado por `backend/server.js`. |
| `PORT` | **Solo Backend** (`backend/.env`) | `3001` | Puerto del servidor Express local. |

---

## 3. Arquitectura

### Componentes del sistema
- **Frontend (SPA React 19 + TypeScript + Vite):**
  - Interfaz e-commerce con catálogo filtrable, detalle de prenda con stock en vivo por talla (`S/M/L/XL`), carrito lateral/completo con **Zustand** (`src/stores/use-cart-store.ts`) y checkout validado con `@mantine/form` + `zod/v4`.
  - Módulo **Asesor de Outfit con IA** (`src/components/ai/AiStylistSection.tsx`), con persistencia conversacional en sesión (`src/stores/use-ai-advisor-store.ts` usando `sessionStorage`) para conservar el historial y las tarjetas recomendadas al navegar entre páginas.
  - Validación estricta de entrada y de respuesta JSON mediante `zod/v4` (`src/schemas/ai-advisor-schema.ts`) y manejo controlado de fallos de red o formato (`src/services/ai-advisor-service.ts`).
- **Backend / API (`backend/server.js`):**
  - Servidor ligero **Node.js + Express** que protege la `GEMINI_API_KEY` fuera del navegador, construye prompts enriquecidos con el catálogo real y consulta la API REST de **Google AI Studio (Gemini)** solicitando salida estructurada (`responseMimeType: "application/json"`).
- **Simulador Estructurado (Mock):**
  - Cuando la aplicación se publica en un entorno puramente estático sin servidor Node.js activo (como Amazon S3 sin backend público conectado), `ai-advisor-service.ts` opera en modo simulador analizando clima, talla/estatura, categoría y presupuesto sobre el inventario real de `src/data/mock-catalog.ts`, devolviendo el mismo contrato JSON validado por Zod.

### Flujo CI/CD desde `git push` hasta publicación en Amazon S3
1. **`git push` / Pull Request hacia `main`:** Dispara automáticamente el workflow `.github/workflows/ci.yml` en GitHub Actions.
2. **Instalación y Validación (Job `quality-and-build`):** Instala dependencias exactas con `pnpm install --frozen-lockfile`, ejecuta el análisis estático (`pnpm run lint` con Oxlint) y verifica tipos + compilación (`pnpm run build` con `tsc -b && vite build`).
3. **Generación de Build y Artifact (`dist/`):** Vite genera únicamente los activos estáticos optimizados del frontend (`index.html` y `assets/`) en `dist/` (sin incluir `backend/` ni variables secretas) y los publica como artifact `dist-atypico-studio` mediante `actions/upload-artifact@v4`.
4. **Control de Publicación y Hosting en Amazon S3 (Job `deploy-s3`):** El despliegue depende de `quality-and-build` (`needs: quality-and-build`) y solo se ejecuta en eventos `push` sobre `refs/heads/main` excluyendo Pull Requests. Descarga el artifact y lo sincroniza con el bucket configurado de **Amazon S3 Static Website Hosting** (`aws s3 sync dist/ s3://... --delete`).
5. **Capa CDN (Referencia arquitectónica):** En un entorno productivo completo, **Amazon CloudFront** se ubica frente al bucket de S3 como red de distribución de contenido (CDN) para cachear activos globalmente y habilitar cifrado HTTPS.

---

## 4. Limitaciones

- **Endpoint HTTP de Amazon S3:** El servicio *Static Website Hosting* de Amazon S3 expone únicamente el protocolo **HTTP** (`http://...s3-website-us-east-1.amazonaws.com/`). Para servir el sitio bajo **HTTPS** con certificado SSL/TLS y dominio personalizado es necesario añadir una capa adicional como **Amazon CloudFront**.
- **Alcance estático de S3 (sin backend Node.js):** Amazon S3 solo sirve archivos estáticos de `dist/` y no ejecuta `backend/server.js`. Para usar respuestas en tiempo real de Google AI Studio directamente desde el enlace de S3, el backend debe desplegarse aparte en un servicio HTTPS con CORS habilitado y configurarse mediante `VITE_AI_API_URL`; de lo contrario, el frontend opera con el simulador Mock estructurado.
- **Restricciones de AWS Academy Learner Lab:** Las credenciales de sesión de AWS Academy (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` y `AWS_SESSION_TOKEN`) son temporales y caducan al finalizar el tiempo del laboratorio, por lo que deben renovarse en GitHub Secrets antes de ejecutar nuevos despliegues automáticos.
- **Enrutamiento SPA en recargas directas:** Al tratarse de una Single Page Application alojada en S3, si se recarga el navegador directamente en una subruta (ej. `/producto/...`), el bucket S3 debe apuntar tanto el documento de índice como el de error a `index.html` para delegar la ruta a React Router.
