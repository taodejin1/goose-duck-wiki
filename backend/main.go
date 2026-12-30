package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"

	"goose-duck-wiki/backend/internal/config"
	"goose-duck-wiki/backend/internal/db"
	"goose-duck-wiki/backend/internal/router"
	"goose-duck-wiki/backend/internal/seed"
	"goose-duck-wiki/backend/internal/webui"
)

func resolveStandalonePaths(cfg *config.Config) {
	if !webui.Enabled() {
		return
	}
	exePath, err := os.Executable()
	if err != nil {
		return
	}
	exeDir := filepath.Dir(exePath)
	if os.Getenv("DB_PATH") == "" {
		cfg.DBPath = filepath.Join(exeDir, "data", "goose_duck.db")
	}
	if os.Getenv("UPLOAD_DIR") == "" {
		cfg.UploadDir = filepath.Join(exeDir, "uploads")
	}
}

func listenWithFallback(preferredPort string) (net.Listener, string, error) {
	ln, err := net.Listen("tcp", ":"+preferredPort)
	if err == nil {
		return ln, preferredPort, nil
	}
	if !webui.Enabled() || os.Getenv("PORT") != "" {
		return nil, "", err
	}
	basePort, parseErr := strconv.Atoi(preferredPort)
	if parseErr != nil {
		return nil, "", err
	}
	for p := basePort + 1; p <= basePort+10; p++ {
		cand := strconv.Itoa(p)
		ln, tryErr := net.Listen("tcp", ":"+cand)
		if tryErr == nil {
			return ln, cand, nil
		}
	}
	return nil, "", err
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		log.Printf("[WARN] failed to auto-open browser: %v", err)
	}
}

func main() {
	cfg := config.Load()
	resolveStandalonePaths(&cfg)

	if webui.Enabled() && os.Getenv("GIN_MODE") == "" {
		gin.SetMode(gin.ReleaseMode)
	}

	if err := os.MkdirAll(cfg.UploadDir, 0o755); err != nil {
		log.Fatalf("failed to create upload dir %s: %v", cfg.UploadDir, err)
	}

	database, err := db.Init(cfg.DBPath)
	if err != nil {
		log.Fatalf("failed to initialize database: %v", err)
	}

	if err := seed.SyncSeedData(database); err != nil {
		log.Fatalf("failed to sync seed roles and pro ratings: %v", err)
	}

	engine := router.NewWithUI(database, cfg, webui.FS())
	ln, boundPort, err := listenWithFallback(cfg.Port)
	if err != nil {
		log.Fatalf("failed to listen on port %s: %v", cfg.Port, err)
	}
	srv := &http.Server{
		Handler: engine,
	}

	baseURL := fmt.Sprintf("http://localhost:%s", boundPort)
	if webui.Enabled() {
		fmt.Println("====================================================")
		fmt.Println("  鹅鸭杀手游图鉴 & 单局记牌器 已启动！")
		fmt.Printf("  访问地址: %s\n", baseURL)
		fmt.Printf("  记牌器:   %s/tracker\n", baseURL)
		fmt.Printf("  数据文件: %s\n", cfg.DBPath)
		if cfg.UsingDefaultAdminToken {
			fmt.Printf("  管理口令: %s\n", cfg.AdminToken)
		}
		fmt.Println("  退出方式: 直接关闭此窗口，或按 Ctrl+C")
		fmt.Println("====================================================")
	} else {
		if cfg.UsingDefaultAdminToken {
			log.Printf("[WARN] ADMIN_TOKEN not set, using default dev token: %s", cfg.AdminToken)
		}
		log.Printf("Goose Goose Duck Wiki API listening on %s", baseURL)
	}

	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server failed: %v", err)
		}
	}()

	if webui.Enabled() && os.Getenv("NO_BROWSER") != "1" {
		go func() {
			time.Sleep(250 * time.Millisecond)
			openBrowser(baseURL)
		}()
	}

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("graceful shutdown error: %v", err)
	}
	log.Println("server stopped")
}
