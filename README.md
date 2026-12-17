# GUESTRA — Smart Guest Onboarding & Visitor Management System

GUESTRA is a Gemini-powered, privacy-first Smart Guest Onboarding and Visitor Management System built for **iGrid Laboratory**.

## Project Structure

```text
GUESTRA/
├── backend/          # Django + DRF + PostgreSQL + JWT + Gemini backend
├── frontend/         # React + Vite + Tailwind CSS + React Router + Axios
├── raspberry_pi/     # Kiosk hardware / Raspberry Pi display & peripheral setup
├── docs/             # Architecture, API, and operational documentation
├── .env.example      # Environment variable template (placeholders only)
├── .gitignore
├── docker-compose.yml
└── README.md
```

## Prerequisites

- **Python** 3.10+
- **Node.js** 20+ and **npm** 10+
- **PostgreSQL** 15+ (or Docker Desktop / Docker Compose)
- A **Google Gemini API key** (configured on the backend only)

## Environment Setup

1. Copy `.env.example` to `.env` at the repository root:

   ```bash
   cp .env.example .env
   ```

2. Update `.env` with your PostgreSQL credentials, strong cryptographic keys (`DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY`, `QR_SIGNING_SECRET`), and `GEMINI_API_KEY`.

> **Security Note:** Never commit `.env` or expose `GEMINI_API_KEY` in frontend code or `VITE_*` variables.

## Local Development Setup

### 1. Backend (Django + DRF)

```bash
cd backend
python -m venv .venv

# Activate virtual environment:
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
python manage.py check
python manage.py migrate
python manage.py runserver
```

The backend API will run at `http://localhost:8000`.

### 2. Frontend (React + Vite + Tailwind CSS)

```bash
cd frontend
npm install
npm run dev
```

The frontend app will run at `http://localhost:5173`.

## Docker Setup (Optional)

Ensure `.env` is populated at the project root, then run:

```bash
docker compose up --build
```
