package config

import (
	"os"
	"strings"
)

const defaultAdminToken = "dev-admin-123"

type Config struct {
	Port                   string
	DBPath                 string
	UploadDir              string
	AdminToken             string
	CORSOrigin             string
	UsingDefaultAdminToken bool
}

func Load() Config {
	adminToken := strings.TrimSpace(os.Getenv("ADMIN_TOKEN"))
	usingDefault := false
	if adminToken == "" {
		adminToken = defaultAdminToken
		usingDefault = true
	}

	return Config{
		Port:                   envOrDefault("PORT", "8080"),
		DBPath:                 envOrDefault("DB_PATH", "./data/goose_duck.db"),
		UploadDir:              envOrDefault("UPLOAD_DIR", "./uploads"),
		AdminToken:             adminToken,
		CORSOrigin:             envOrDefault("CORS_ORIGIN", "*"),
		UsingDefaultAdminToken: usingDefault,
	}
}

func envOrDefault(key, fallback string) string {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	return val
}
