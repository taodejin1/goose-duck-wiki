package router

import (
	"io/fs"
	"net/http"
	"path"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"goose-duck-wiki/backend/internal/config"
	"goose-duck-wiki/backend/internal/handler"
	"goose-duck-wiki/backend/internal/middleware"
)

func New(database *gorm.DB, cfg config.Config) *gin.Engine {
	return NewWithUI(database, cfg, nil)
}

func NewWithUI(database *gorm.DB, cfg config.Config, staticFS fs.FS) *gin.Engine {
	r := gin.Default()
	r.MaxMultipartMemory = 4 << 20
	r.Use(middleware.CORS(cfg.CORSOrigin))

	r.Static("/uploads", cfg.UploadDir)

	roleHandler := handler.NewRoleHandler(database)
	interactionHandler := handler.NewInteractionHandler(database)
	adminHandler := handler.NewAdminHandler(database, cfg.UploadDir)

	api := r.Group("/api")
	{
		api.GET("/health", roleHandler.Health)

		roles := api.Group("/roles")
		roles.Use(middleware.OptionalVisitor())
		{
			roles.GET("", roleHandler.ListRoles)
			roles.GET("/:id", roleHandler.GetRole)
		}

		interactions := api.Group("/roles/:id")
		interactions.Use(middleware.RequireVisitor())
		{
			interactions.PUT("/rating", interactionHandler.UpsertRating)
			interactions.DELETE("/rating", interactionHandler.DeleteRating)
			interactions.POST("/favorite", interactionHandler.AddFavorite)
			interactions.DELETE("/favorite", interactionHandler.RemoveFavorite)
		}

		admin := api.Group("/admin")
		admin.Use(middleware.AdminAuth(cfg.AdminToken))
		{
			admin.GET("/verify", adminHandler.Verify)
			admin.POST("/roles", adminHandler.CreateRole)
			admin.PUT("/roles/:id", adminHandler.UpdateRole)
			admin.DELETE("/roles/:id", adminHandler.DeleteRole)
			admin.POST("/upload", adminHandler.UploadAvatar)
		}
	}

	if staticFS != nil {
		fileServer := http.FileServer(http.FS(staticFS))
		indexHTML, indexErr := fs.ReadFile(staticFS, "index.html")

		r.NoRoute(func(c *gin.Context) {
			reqPath := c.Request.URL.Path
			if (c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead) ||
				strings.HasPrefix(reqPath, "/api/") || reqPath == "/api" ||
				strings.HasPrefix(reqPath, "/uploads/") || reqPath == "/uploads" {
				c.JSON(http.StatusNotFound, gin.H{"error": "not found"})
				return
			}

			cleaned := strings.TrimPrefix(path.Clean("/"+reqPath), "/")
			if cleaned != "" && cleaned != "." {
				if f, err := staticFS.Open(cleaned); err == nil {
					stat, statErr := f.Stat()
					_ = f.Close()
					if statErr == nil && !stat.IsDir() {
						if strings.HasPrefix(cleaned, "assets/") {
							c.Header("Cache-Control", "public, max-age=31536000, immutable")
						}
						fileServer.ServeHTTP(c.Writer, c.Request)
						return
					}
				}
			}

			if indexErr != nil {
				c.String(http.StatusInternalServerError, "embedded frontend missing index.html")
				return
			}
			c.Header("Cache-Control", "no-cache")
			c.Data(http.StatusOK, "text/html; charset=utf-8", indexHTML)
		})
	}

	return r
}
