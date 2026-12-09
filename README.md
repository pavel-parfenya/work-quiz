# Новогодний квиз Foundevs

Монорепозиторий на TypeScript (`strict: true`) с разделёнными API и Web-приложениями:

- `packages/shared` (`@work-quiz/shared`) — общие типы, константы форматов, маскоты, правила раскладки и viewport.
- `apps/api` (`@work-quiz/api`) — **NestJS 12** REST + SSE API (порт `4444`, хранение вопросов, медиа и состояния игры).
- `apps/web` (`@work-quiz/web`) — **Next.js 16** (App Router, React 19, Radix Themes, порт `3333`, проксирование `/api/*` и `/admin/api/*` на API + CSP и редиректы при закрытом квизе).

## Локальный запуск

Нужен Node.js 22 или новее.

```sh
npm ci
npm run build
```

Запуск в двух терминалах (или `npm run dev:api` и `npm run dev:web` в режиме разработки):

```sh
# Терминал 1 — NestJS API (по умолчанию http://127.0.0.1:4444)
npm run dev:api

# Терминал 2 — Next.js Web (по умолчанию http://127.0.0.1:3333)
npm run dev:web
```

Проверка типов, сборка и тесты всего монорепозитория:

```sh
npm run typecheck
npm run build
npm test
```

## Деплой через Docker Compose

Создайте `.env` на основе `.env.example` и задайте публичный адрес (`https://...`), логин администратора и два случайно сгенерированных секрета (`QUIZ_ADMIN_PASSWORD`, `QUIZ_HOST_CODE`):

```sh
install -m 600 .env.example .env
openssl rand -hex 24
openssl rand -hex 24
docker compose up -d --build --wait
docker compose ps
```

В `NODE_ENV=production` API завершает запуск с ошибкой, если не заданы реальные `QUIZ_ADMIN_USERNAME`, `QUIZ_ADMIN_PASSWORD` и `QUIZ_HOST_CODE` (демо-значения отклоняются).

`compose.yaml` поднимает два контейнера:
- `api` (внутренний порт `4444`, том `quiz-data:/app/data`)
- `web` (публикуется на `127.0.0.1:${QUIZ_HTTP_PORT:-3333}`, обращается к `http://api:4444`)

Для HTTPS-прокси (например, Caddy): разрешите размер тела запроса не менее 30 МБ и отключите буферизацию для `/api/game/events`.

## Основные маршруты

- `/` — форма сбора вопросов (с входом автора по никнейму и «Моими вопросами»).
- `/screen` — общий экран игры (лобби с QR-кодом, управление организатора, раунды, события, гонка, итоги).
- `/play` — экран игрока.
- `/preview` — полноэкранный предпросмотр черновика вопроса.
- `/admin` и `/admin/questions/[id]` — кабинет администратора (активация квиза, просмотр/удаление вопросов, сброс).
- `/api/health` — healthcheck API.

При локальном запуске (`NODE_ENV !== 'production'`): логин/пароль админа — `admin`/`admin`, код организатора — `sosiloh`.
