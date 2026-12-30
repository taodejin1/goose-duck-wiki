package handler

import (
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"goose-duck-wiki/backend/internal/model"
)

const maxUploadSize = 2 << 20 // 2 MB

var (
	slugPattern   = regexp.MustCompile(`^[a-z0-9-]+$`)
	allowedImages = map[string]string{
		"image/png":  ".png",
		"image/jpeg": ".jpg",
		"image/webp": ".webp",
		"image/gif":  ".gif",
	}
)

type AdminHandler struct {
	db        *gorm.DB
	uploadDir string
}

func NewAdminHandler(db *gorm.DB, uploadDir string) *AdminHandler {
	return &AdminHandler{db: db, uploadDir: uploadDir}
}

type rolePayload struct {
	Slug         string   `json:"slug"`
	Name         string   `json:"name"`
	EnglishName  string   `json:"english_name"`
	Faction      string   `json:"faction"`
	Tier         string   `json:"tier"`
	ProComment   string   `json:"pro_comment"`
	Tags         []string `json:"tags"`
	AvatarURL    string   `json:"avatar_url"`
	Summary      string   `json:"summary"`
	SkillDetail  string   `json:"skill_detail"`
	WinCondition string   `json:"win_condition"`
	Tips         string   `json:"tips"`
}

func (p *rolePayload) normalizeAndValidate() error {
	p.Slug = strings.ToLower(strings.TrimSpace(p.Slug))
	p.Name = strings.TrimSpace(p.Name)
	p.EnglishName = strings.TrimSpace(p.EnglishName)
	p.Faction = strings.ToLower(strings.TrimSpace(p.Faction))
	p.Tier = strings.ToUpper(strings.TrimSpace(p.Tier))
	p.ProComment = strings.TrimSpace(p.ProComment)
	p.AvatarURL = strings.TrimSpace(p.AvatarURL)
	p.Summary = strings.TrimSpace(p.Summary)
	p.SkillDetail = strings.TrimSpace(p.SkillDetail)
	p.WinCondition = strings.TrimSpace(p.WinCondition)
	p.Tips = strings.TrimSpace(p.Tips)

	switch {
	case p.Name == "":
		return errors.New("角色名称不能为空")
	case p.Slug == "" || !slugPattern.MatchString(p.Slug):
		return errors.New("角色标识 slug 只能包含小写字母、数字和短横线")
	case !model.IsValidFaction(p.Faction):
		return errors.New("阵营必须是 goose、duck 或 neutral")
	case !model.IsValidTier(p.Tier):
		return errors.New("强度梯度必须是 T0、T1、T2、T3 或留空")
	case p.Summary == "":
		return errors.New("一句话简介不能为空")
	case p.SkillDetail == "":
		return errors.New("技能机制不能为空")
	case p.WinCondition == "":
		return errors.New("获胜条件不能为空")
	default:
		return nil
	}
}

func isUniqueConstraintError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "unique constraint") || strings.Contains(msg, "duplicate")
}

func (h *AdminHandler) Verify(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"valid": true})
}

func (h *AdminHandler) CreateRole(c *gin.Context) {
	var payload rolePayload
	if err := c.ShouldBindJSON(&payload); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求参数格式错误"})
		return
	}
	if err := payload.normalizeAndValidate(); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var exists int64
	if err := h.db.Model(&model.Role{}).Where("slug = ?", payload.Slug).Count(&exists).Error; err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "校验 slug 失败"})
		return
	}
	if exists > 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "该 slug 已存在，请更换唯一标识"})
		return
	}

	role := model.Role{
		Slug:         payload.Slug,
		Name:         payload.Name,
		EnglishName:  payload.EnglishName,
		Faction:      payload.Faction,
		Tier:         payload.Tier,
		ProComment:   payload.ProComment,
		Tags:         model.MarshalTags(payload.Tags),
		AvatarURL:    payload.AvatarURL,
		Summary:      payload.Summary,
		SkillDetail:  payload.SkillDetail,
		WinCondition: payload.WinCondition,
		Tips:         payload.Tips,
	}
	if err := h.db.Create(&role).Error; err != nil {
		if isUniqueConstraintError(err) {
			c.JSON(http.StatusConflict, gin.H{"error": "该 slug 已存在，请更换唯一标识"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "创建角色失败"})
		return
	}

	c.JSON(http.StatusCreated, model.ToDTO(role, nil, false))
}

func (h *AdminHandler) UpdateRole(c *gin.Context) {
	var payload rolePayload
	if err := c.ShouldBindJSON(&payload); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请求参数格式错误"})
		return
	}
	if err := payload.normalizeAndValidate(); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	param := c.Param("id")
	var updated model.Role

	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}

		var exists int64
		if err := tx.Model(&model.Role{}).
			Where("slug = ? AND id <> ?", payload.Slug, role.ID).
			Count(&exists).Error; err != nil {
			return err
		}
		if exists > 0 {
			return errSlugConflict
		}

		updates := map[string]any{
			"slug":          payload.Slug,
			"name":          payload.Name,
			"english_name":  payload.EnglishName,
			"faction":       payload.Faction,
			"tier":          payload.Tier,
			"pro_comment":   payload.ProComment,
			"tags":          model.MarshalTags(payload.Tags),
			"avatar_url":    payload.AvatarURL,
			"summary":       payload.Summary,
			"skill_detail":  payload.SkillDetail,
			"win_condition": payload.WinCondition,
			"tips":          payload.Tips,
		}
		if err := tx.Model(&role).Updates(updates).Error; err != nil {
			return err
		}
		if err := tx.First(&updated, role.ID).Error; err != nil {
			return err
		}
		return nil
	})

	if err != nil {
		switch {
		case errors.Is(err, gorm.ErrRecordNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
		case errors.Is(err, errSlugConflict) || isUniqueConstraintError(err):
			c.JSON(http.StatusConflict, gin.H{"error": "该 slug 已被其他角色占用"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "更新角色失败"})
		}
		return
	}

	c.JSON(http.StatusOK, model.ToDTO(updated, nil, false))
}

var errSlugConflict = errors.New("slug conflict")

func (h *AdminHandler) DeleteRole(c *gin.Context) {
	param := c.Param("id")
	var deletedID uint

	err := h.db.Transaction(func(tx *gorm.DB) error {
		role, err := findRoleByParam(tx, param)
		if err != nil {
			return err
		}
		deletedID = role.ID

		if err := tx.Where("role_id = ?", role.ID).Delete(&model.RoleRating{}).Error; err != nil {
			return err
		}
		if err := tx.Where("role_id = ?", role.ID).Delete(&model.RoleFavorite{}).Error; err != nil {
			return err
		}
		return tx.Delete(&role).Error
	})

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			c.JSON(http.StatusNotFound, gin.H{"error": "角色不存在"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "删除角色失败"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"deleted": true, "id": deletedID})
}

func (h *AdminHandler) UploadAvatar(c *gin.Context) {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请选择要上传的图片文件"})
		return
	}
	if fileHeader.Size > maxUploadSize {
		c.JSON(http.StatusBadRequest, gin.H{"error": "图片大小不能超过 2MB"})
		return
	}

	f, err := fileHeader.Open()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "读取上传文件失败"})
		return
	}
	defer f.Close()

	data, err := io.ReadAll(io.LimitReader(f, maxUploadSize+1))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "读取文件内容失败"})
		return
	}
	if len(data) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "上传文件为空"})
		return
	}
	if len(data) > maxUploadSize {
		c.JSON(http.StatusBadRequest, gin.H{"error": "图片大小不能超过 2MB"})
		return
	}

	contentType := http.DetectContentType(data)
	ext, ok := allowedImages[contentType]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "仅支持 PNG、JPEG、WebP 或 GIF 格式图片"})
		return
	}

	if err := os.MkdirAll(h.uploadDir, 0o755); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "创建上传目录失败"})
		return
	}

	filename := uuid.NewString() + ext
	targetPath := filepath.Join(h.uploadDir, filename)
	if err := os.WriteFile(targetPath, data, 0o644); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "保存图片失败"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"url": "/uploads/" + filename})
}
