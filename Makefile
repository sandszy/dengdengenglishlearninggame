dev:
	sh scripts/dev.sh

test:
	cd backend && GOCACHE=$(PWD)/.cache/go-build go test ./...
	cd frontend && npm test
