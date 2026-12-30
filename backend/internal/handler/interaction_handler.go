package handler

import (
	"errors"
	"math"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"goose-duck-wiki/backend/internal/middleware"
	"goose-duck-wiki/backend/internal/model"
)

type InteractionHandler struct {
	db *gorm.DB
}

func NewInteractionHandler(db *gorm.DB) *InteractionHandler {
	return &InteractionHandler{db: db}
}

type ratingRequest struct {
	Score int `json:"score"`
}

func (h *InteractionHandler) UpsertRating(c *gin.Context) {
	var req ratingRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Score < 1 || req.Score > 5 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "评分必须是 1 到 5 之间的整数"})
		return
	}

	visitorID := middleware.GetVisitorID(c)
	param := c.Param("id")

	var updatedRole model.Role
	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}

		record := model.RoleRating{
			RoleID:    role.ID,
			VisitorID: visitorID,
			Score:     req.Score,
			UpdatedAt: time.Now(),
		}
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "role_id"}, {Name: "visitor_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"score", "updated_at"}),
		}).Create(&record).Error; err != nil {
			return err
		}

		avg, count, err := recomputeRatingStats(tx, role.ID)
		if err != nil {
			return err
		}
		role.AvgRating = avg
		role.RatingCount = count
		if err := tx.Model(&role).Updates(map[string]any{
			"avg_rating":   avg,
			"rating_count": count,
		}).Error; err != nil {
			return err
		}
		updatedRole = role
		return nil
	})

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "提交评分失败"})
		return
	}

	dto, err := buildRoleDTOForVisitor(h.db, updatedRole, visitorID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取更新后的角色失败"})
		return
	}
	c.JSON(http.StatusOK, dto)
}

func (h *InteractionHandler) DeleteRating(c *gin.Context) {
	visitorID := middleware.GetVisitorID(c)
	param := c.Param("id")

	var updatedRole model.Role
	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}

		if err := tx.Where("role_id = ? AND visitor_id = ?", role.ID, visitorID).
			Delete(&model.RoleRating{}).Error; err != nil {
			return err
		}

		avg, count, err := recomputeRatingStats(tx, role.ID)
		if err != nil {
			return err
		}
		role.AvgRating = avg
		role.RatingCount = count
		if err := tx.Model(&role).Updates(map[string]any{
			"avg_rating":   avg,
			"rating_count": count,
		}).Error; err != nil {
			return err
		}
		updatedRole = role
		return nil
	})

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "清除评分失败"})
		return
	}

	dto, err := buildRoleDTOForVisitor(h.db, updatedRole, visitorID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取更新后的角色失败"})
		return
	}
	c.JSON(http.StatusOK, dto)
}

func (h *InteractionHandler) AddFavorite(c *gin.Context) {
	visitorID := middleware.GetVisitorID(c)
	param := c.Param("id")

	var updatedRole model.Role
	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}

		fav := model.RoleFavorite{
			RoleID:    role.ID,
			VisitorID: visitorID,
		}
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "role_id"}, {Name: "visitor_id"}},
			DoNothing: true,
		}).Create(&fav).Error; err != nil {
			return err
		}

		count, err := recomputeFavoriteCount(tx, role.ID)
		if err != nil {
			return err
		}
		role.FavoriteCount = count
		if err := tx.Model(&role).Update("favorite_count", count).Error; err != nil {
			return err
		}
		updatedRole = role
		return nil
	})

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "收藏失败"})
		return
	}

	dto, err := buildRoleDTOForVisitor(h.db, updatedRole, visitorID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取更新后的角色失败"})
		return
	}
	c.JSON(http.StatusOK, dto)
}

func (h *InteractionHandler) RemoveFavorite(c *gin.Context) {
	visitorID := middleware.GetVisitorID(c)
	param := c.Param("id")

	var updatedRole model.Role
	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}

		if err := tx.Where("role_id = ? AND visitor_id = ?", role.ID, visitorID).
			Delete(&model.RoleFavorite{}).Error; err != nil {
			return err
		}

		count, err := recomputeFavoriteCount(tx, role.ID)
		if err != nil {
			return err
		}
		role.FavoriteCount = count
		if err := tx.Model(&role).Update("favorite_count", count).Error; err != nil {
			return err
		}
		updatedRole = role
		return nil
	})

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "取消收藏失败"})
		return
	}

	dto, err := buildRoleDTOForVisitor(h.db, updatedRole, visitorID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取更新后的角色失败"})
		return
	}
	c.JSON(http.StatusOK, dto)
}

func recomputeRatingStats(tx *gorm.DB, roleID uint) (float64, int, error) {
	var stats struct {
		Avg   float64
		Count int64
	}
	if err := tx.Model(&model.RoleRating{}).
		Select("COALESCE(AVG(score), 0) AS avg, COUNT(*) AS count").
		Where("role_id = ?", roleID).
		Scan(&stats).Error; err != nil {
		return 0, 0, err
	}
	avg := math.Round(stats.Avg*100) / 100
	return avg, int(stats.Count), nil
}

func recomputeFavoriteCount(tx *gorm.DB, roleID uint) (int, error) {
	var count int64
	if err := tx.Model(&model.RoleFavorite{}).
		Where("role_id = ?", roleID).
		Count(&count).Error; err != nil {
		return 0, err
	}
	return int(count), nil
}
