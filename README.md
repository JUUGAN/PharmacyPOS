# MediFlow Pharmacy POS

A local web-based Point of Sale system for Kenya pharmacies.

## Quick Start

1. Copy `.env.example` to `.env` and fill in your PostgreSQL password
2. Run `npm install` from this folder
3. Run `npx prisma db push` to create the database tables
4. Run `npm run db:seed` to load initial data
5. Double-click `start.bat` to start the server
6. Open **http://localhost:3001** in your browser
7. Login: **admin** / **admin123**

See the installation guide (INSTALL.html) for full step-by-step instructions.

## Stack

- **Frontend**: React + TypeScript + Vite + TailwindCSS
- **Backend**: Node.js + Express + TypeScript
- **Database**: PostgreSQL 15+ via Prisma ORM
- **Auth**: JWT

## Dev Mode

Run backend and frontend separately so hot-reload works:

```
# Terminal 1 — backend
cd server
npm run dev

# Terminal 2 — frontend
cd client
npm run dev
# Open http://localhost:5173
```

In dev mode the frontend (port 5173) proxies all /api/ calls to the backend (port 3001).
