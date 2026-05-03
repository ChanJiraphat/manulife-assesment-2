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

