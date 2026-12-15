package config

import (
	"os"
	"path/filepath"
)

// Config holds runtime configuration for the signing portal server.
type Config struct {
	Port              string
	AdesifyEngineURL  string
	AdesifyMockPkiURL string
	AdesifyJWTToken   string
	DefaultTSAProfile string
	StorageBaseDir    string
	PortalDataDir     string
	PortalPublicURL   string
	CertsDir          string
	StaticDir         string
}

// Load reads configuration from environment variables with sensible defaults.
func Load() Config {
	storageBase := envOr("STORAGE_BASE_DIR", "/storage")
	portalData := envOr("PORTAL_DATA_DIR", "/app/data")
	certsDir := envOr("CERTS_DIR", filepath.Join(storageBase, "certs"))

	return Config{
		Port:              envOr("PORT", "8090"),
		AdesifyEngineURL:  envOr("ADESIFY_ENGINE_URL", "http://localhost:18080"),
		AdesifyMockPkiURL: envOr("ADESIFY_MOCK_PKI_URL", "http://localhost:18081"),
		AdesifyJWTToken:   os.Getenv("ADESIFY_JWT_TOKEN"),
		DefaultTSAProfile: envOr("ADESIFY_TSA_PROFILE", "test"),
		StorageBaseDir:    storageBase,
		PortalDataDir:     portalData,
		PortalPublicURL:   os.Getenv("PORTAL_PUBLIC_URL"),
		CertsDir:          certsDir,
		StaticDir:         envOr("STATIC_DIR", "/app/static"),
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
