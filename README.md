# EMEVEND Backend

**Buy and sell with confidence.**

The EMEVEND backend is a REST API built with Node.js, Express, TypeScript, and PostgreSQL.

## Requirements

- Node.js 20 or newer
- npm
- PostgreSQL
- Integration credentials for the services enabled in your environment

## Setup

Install dependencies:

~~~bash
npm install
~~~

Copy .env.example to .env and configure the required values. Keep credentials private and do not commit .env.

Start the development API:

~~~bash
npm run dev
~~~

The default local API base is http://localhost:4000/api/v1. Health endpoints are available at /health/live and /health/ready.

## Commands

| Command | Description |
| --- | --- |
| npm run dev | Start the API in watch mode |
| npm run typecheck | Check TypeScript |
| npm run build | Compile the API |
| npm start | Start the compiled API |
| npm run worker | Start the background worker |
| npm run image-analysis:worker | Start the image analysis worker |
| npm run db:generate | Generate database migrations |
| npm run db:migrate | Apply database migrations |
| npm test | Run the test suite |

## Code layout

- src/modules: application modules
- src/database: database connection and schemas
- src/middleware: request middleware
- src/infrastructure: shared integrations
- src/health: health endpoints
- src/workers: background workers

## Configuration

The .env.example file lists supported environment variables. Configure database, session, CORS, email, storage, payment, and worker settings as required for your environment. Use production secrets only in the deployment environment.
