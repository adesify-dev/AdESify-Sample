package main

import (
	"log"
	"net/http"
	"path/filepath"
	"time"

	"adesify-signing-portal/internal/adesify"
	"adesify-signing-portal/internal/api"
	"adesify-signing-portal/internal/config"
	"adesify-signing-portal/internal/db"
	"adesify-signing-portal/internal/workflow"
)

func main() {
	cfg := config.Load()

	workflow.EnsureSharedStoragePermissions(cfg.PortalDataDir)

	dbPath := filepath.Join(cfg.PortalDataDir, "portal.db")
	store, err := db.Open(dbPath)
	if err != nil {
		log.Fatalf("failed to open sqlite store at %s: %v", dbPath, err)
	}
	defer store.Close()

	client := adesify.NewClient(cfg.AdesifyEngineURL, cfg.AdesifyMockPkiURL, cfg.AdesifyJWTToken)
	svc := workflow.NewService(cfg, store, client)
	srv := api.NewServer(cfg, store, client, svc)

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Routes(),
		ReadHeaderTimeout: 15 * time.Second,
	}

	log.Printf("AdESify Demo Signing Portal listening on :%s (engine=%s, mockPki=%s, tsa=%s)",
		cfg.Port, cfg.AdesifyEngineURL, cfg.AdesifyMockPkiURL, cfg.DefaultTSAProfile)
	if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("server failed: %v", err)
	}
}
