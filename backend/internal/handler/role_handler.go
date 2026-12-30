package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"goose-duck-wiki/backend/internal/middleware"
	"goose-duck-wiki/backend/internal/model"
)

type RoleHandler struct {
	db *gorm.DB
}

func NewRoleHandler(db *gorm.DB) *RoleHandler {
	return &RoleHandler{db: db}
}

func (h *RoleHandler) Health(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

func (h *RoleHandler) ListRoles(c *gin.Context) {
	visitorID := middleware.GetVisitorID(c)
	faction := strings.TrimSpace(strings.ToLower(c.Query("faction")))
	if faction != "" && faction != "all" && !model.IsValidFaction(faction) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "无效的阵营筛选参数"})
		return
	}

	rawTier := strings.TrimSpace(c.Query("tier"))
	tier := strings.ToUpper(rawTier)
	if tier != "" && tier != "ALL" && !model.IsValidTier(tier) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "无效的强度梯度参数"})
		return
	}

	sortParam := strings.TrimSpace(strings.ToLower(c.DefaultQuery("sort", "default")))
	orderClause := "id ASC"
	switch sortParam {
	case "", "default":
		orderClause = "id ASC"
	case "rating_desc":
		orderClause = "avg_rating DESC, rating_count DESC, id ASC"
	case "favorite_desc":
		orderClause = "favorite_count DESC, avg_rating DESC, id ASC"
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "无效的排序参数"})
		return
	}

	favoritesOnly := strings.EqualFold(strings.TrimSpace(c.Query("favorites")), "true")
	q := strings.TrimSpace(strings.ToLower(c.Query("q")))

	ratingMap := make(map[uint]int)
	favMap := make(map[uint]bool)
	favoriteTotal := 0

	if visitorID != "" {
		var ratings []model.RoleRating
		if err := h.db.Where("visitor_id = ?", visitorID).Find(&ratings).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "读取评分记录失败"})
			return
		}
		for _, r := range ratings {
			ratingMap[r.RoleID] = r.Score
		}

		var favs []model.RoleFavorite
		if err := h.db.Where("visitor_id = ?", visitorID).Find(&favs).Error; err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "读取收藏记录失败"})
			return
		}
		for _, f := range favs {
			favMap[f.RoleID] = true
		}
		favoriteTotal = len(favs)
	}

	query := h.db.Model(&model.Role{})
	if faction != "" && faction != "all" {
		query = query.Where("faction = ?", faction)
	}
	if tier != "" && tier != "ALL" {
		query = query.Where("tier = ?", tier)
	}
	if q != "" {
		like := "%" + q + "%"
		query = query.Where(
			"LOWER(name) LIKE ? OR LOWER(english_name) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(summary) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(skill_detail) LIKE ? OR LOWER(pro_comment) LIKE ?",
			like, like, like, like, like, like, like,
		)
	}
	if favoritesOnly {
		if len(favMap) == 0 {
			c.JSON(http.StatusOK, gin.H{
				"items":          []model.RoleDTO{},
				"total":          0,
				"favorite_total": favoriteTotal,
			})
			return
		}
		favIDs := make([]uint, 0, len(favMap))
		for id := range favMap {
			favIDs = append(favIDs, id)
		}
		query = query.Where("id IN ?", favIDs)
	}

	var roles []model.Role
	if err := query.Order(orderClause).Find(&roles).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "查询角色列表失败"})
		return
	}

	items := make([]model.RoleDTO, 0, len(roles))
	for _, role := range roles {
		var myRating *int
		if score, ok := ratingMap[role.ID]; ok {
			s := score
			myRating = &s
		}
		items = append(items, model.ToDTO(role, myRating, favMap[role.ID]))
	}

	c.JSON(http.StatusOK, gin.H{
		"items":          items,
		"total":          len(items),
		"favorite_total": favoriteTotal,
	})
}

func (h *RoleHandler) GetRole(c *gin.Context) {
	role, err := findRoleByParam(h.db, c.Param("id"))
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "查询角色详情失败"})
		return
	}

	dto, err := buildRoleDTOForVisitor(h.db, role, middleware.GetVisitorID(c))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取角色互动状态失败"})
		return
	}
	c.JSON(http.StatusOK, dto)
}

func findRoleByParam(database *gorm.DB, param string) (model.Role, error) {
	var role model.Role
	param = strings.TrimSpace(param)
	if id, err := strconv.ParseUint(param, 10, 64); err == nil {
		err = database.First(&role, id).Error
		return role, err
	}
	err := database.Where("slug = ?", param).First(&role).Error
	return role, err
}

func buildRoleDTOForVisitor(database *gorm.DB, role model.Role, visitorID string) (model.RoleDTO, error) {
	var myRating *int
	isFavorited := false

	if visitorID != "" {
		var rating model.RoleRating
		err := database.Where("role_id = ? AND visitor_id = ?", role.ID, visitorID).First(&rating).Error
		if err == nil {
			s := rating.Score
			myRating = &s
		} else if !errors.Is(err, gorm.ErrRecordNotFound) {
			return model.RoleDTO{}, err
		}

		var count int64
		if err := database.Model(&model.RoleFavorite{}).
			Where("role_id = ? AND visitor_id = ?", role.ID, visitorID).
			Count(&count).Error; err != nil {
			return model.RoleDTO{}, err
		}
		isFavorited = count > 0
	}

	return model.ToDTO(role, myRating, isFavorited), nil
}
