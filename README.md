# Portfolio Management Dashboard

A Docker-runnable full-stack portfolio dashboard built for the Technology Industrial Placement Program 2026 assessment.

## Features

- JWT login/logout flow
- Portfolio overview with stocks, bonds, and mutual funds
- Current value, purchase price, allocation, gain/loss, and return metrics
- Transaction history for buy/sell activity
- Add and edit investments
- SQLite persistence with seeded demo data

## Demo Login

- Email: `alex.investor@example.com`
- Password: `Password123!`

## Run With Docker Compose

```bash
docker compose up --build
```

Then open:

- Frontend: http://localhost:8080
- Backend health check: http://localhost:4000/api/health

SQLite data is stored in the `portfolio-data` Docker volume.

## JWT/API Testing

After starting the app, test authentication from a terminal:

```bash
TOKEN=$(curl -s -X POST http://localhost:4000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"alex.investor@example.com","password":"Password123!"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0, 'utf8')).token")
```

Protected route with a valid JWT:

```bash
curl -s http://localhost:4000/api/portfolio \
  -H "Authorization: Bearer $TOKEN"
```

Missing JWT should return `401`:

```bash
curl -i http://localhost:4000/api/portfolio
```

Invalid JWT should return `401`:

```bash
curl -i http://localhost:4000/api/portfolio \
  -H "Authorization: Bearer invalid-token"
```

Register a new user and receive a JWT immediately:

```bash
curl -s -X POST http://localhost:4000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"New Investor","email":"new.investor@example.com","password":"Password123!"}'
```

Authenticated sell order:

```bash
curl -s -X POST http://localhost:4000/api/investments/1/sell \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"quantity":1,"price":190,"transactedAt":"2026-05-03"}'
```

Use an `id` from the portfolio response if your local database has different investment IDs.

## Local Development

Backend:

```bash
cd backend
npm install
npm run dev
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```
