.PHONY: help install build-backend build-frontend dev-backend dev-frontend up down logs clean

help:
	@echo "TicTacToe Nakama - Available Commands"
	@echo "======================================"
	@echo "  make install          Install all dependencies"
	@echo "  make build-backend    Compile Nakama TypeScript runtime"
	@echo "  make build-frontend   Build React frontend"
	@echo "  make up               Start Nakama + PostgreSQL (Docker)"
	@echo "  make down             Stop Docker services"
	@echo "  make logs             Follow Nakama logs"
	@echo "  make dev-frontend     Start frontend dev server"
	@echo "  make clean            Remove build artifacts"

install:
	cd backend && npm install
	cd frontend && npm install

build-backend:
	cd backend && npm run build
	@echo "✅ Backend built to backend/build/index.js"

build-frontend:
	cd frontend && npm run build
	@echo "✅ Frontend built to frontend/dist/"

up: build-backend
	docker compose up -d
	@echo "✅ Nakama running at http://localhost:7350"
	@echo "   Console at  http://localhost:7351"

down:
	docker compose down

logs:
	docker compose logs -f nakama

dev-frontend:
	cd frontend && npm run dev

dev: up dev-frontend

clean:
	rm -rf backend/build backend/node_modules
	rm -rf frontend/dist frontend/node_modules
