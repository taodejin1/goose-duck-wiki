package seed

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"goose-duck-wiki/backend/internal/model"
)

const CurrentSeedVersion = "v3-86-roles-full-2026"

//go:embed roles.json
var rolesJSON []byte

type seedRole struct {
	Slug         string   `json:"slug"`
	Name         string   `json:"name"`
	EnglishName  string   `json:"english_name"`
	Faction      string   `json:"faction"`
	Tier         string   `json:"tier"`
	ProComment   string   `json:"pro_comment"`
	ProScores    []int    `json:"pro_scores"`
	Tags         []string `json:"tags"`
	AvatarURL    string   `json:"avatar_url"`
	Summary      string   `json:"summary"`
	SkillDetail  string   `json:"skill_detail"`
	WinCondition string   `json:"win_condition"`
	Tips         string   `json:"tips"`
}

func SeedIfEmpty(database *gorm.DB) error {
	return SyncSeedData(database)
}

func SyncSeedData(database *gorm.DB) error {
	var meta model.AppMeta
	err := database.Where("key = ?", "seed_version").First(&meta).Error
	if err == nil && meta.Value == CurrentSeedVersion {
		return nil
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return fmt.Errorf("check seed_version meta: %w", err)
	}

	var items []seedRole
	if err := json.Unmarshal(rolesJSON, &items); err != nil {
		return fmt.Errorf("unmarshal seed roles: %w", err)
	}

	return database.Transaction(func(tx *gorm.DB) error {
		now := time.Now()
		for _, item := range items {
			var role model.Role
			err := tx.Where("slug = ?", item.Slug).First(&role).Error
			if errors.Is(err, gorm.ErrRecordNotFound) {
				role = model.Role{
					Slug:         item.Slug,
					Name:         item.Name,
					EnglishName:  item.EnglishName,
					Faction:      item.Faction,
					Tier:         item.Tier,
					ProComment:   item.ProComment,
					Tags:         model.MarshalTags(item.Tags),
					AvatarURL:    item.AvatarURL,
					Summary:      item.Summary,
					SkillDetail:  item.SkillDetail,
					WinCondition: item.WinCondition,
					Tips:         item.Tips,
				}
				if err := tx.Create(&role).Error; err != nil {
					return fmt.Errorf("create seed role %s: %w", item.Slug, err)
				}
			} else if err != nil {
				return fmt.Errorf("query seed role %s: %w", item.Slug, err)
			} else {
				updates := map[string]any{}
				if role.Tier == "" && item.Tier != "" {
					updates["tier"] = item.Tier
				}
				if role.ProComment == "" && item.ProComment != "" {
					updates["pro_comment"] = item.ProComment
				}
				if len(updates) > 0 {
					if err := tx.Model(&role).Updates(updates).Error; err != nil {
						return fmt.Errorf("backfill role %s: %w", item.Slug, err)
					}
				}
			}

			if len(item.ProScores) > 0 {
				var existingPro int64
				if err := tx.Model(&model.RoleRating{}).
					Where("role_id = ? AND visitor_id LIKE ?", role.ID, "pro-eval-%").
					Count(&existingPro).Error; err != nil {
					return fmt.Errorf("count pro ratings for %s: %w", item.Slug, err)
				}
				if existingPro == 0 {
					for i, score := range item.ProScores {
						rating := model.RoleRating{
							RoleID:    role.ID,
							VisitorID: fmt.Sprintf("pro-eval-%02d", i+1),
							Score:     score,
							CreatedAt: now,
							UpdatedAt: now,
						}
						if err := tx.Clauses(clause.OnConflict{
							Columns:   []clause.Column{{Name: "role_id"}, {Name: "visitor_id"}},
							DoNothing: true,
						}).Create(&rating).Error; err != nil {
							return fmt.Errorf("seed pro rating for %s: %w", item.Slug, err)
						}
					}
				}
			}

			var stats struct {
				Avg   float64
				Count int64
			}
			if err := tx.Model(&model.RoleRating{}).
				Select("COALESCE(AVG(score), 0) AS avg, COUNT(*) AS count").
				Where("role_id = ?", role.ID).
				Scan(&stats).Error; err != nil {
				return fmt.Errorf("recompute rating stats for %s: %w", item.Slug, err)
			}
			avg := math.Round(stats.Avg*100) / 100
			if err := tx.Model(&role).Updates(map[string]any{
				"avg_rating":   avg,
				"rating_count": int(stats.Count),
			}).Error; err != nil {
				return fmt.Errorf("update rating stats for %s: %w", item.Slug, err)
			}
		}

		versionMeta := model.AppMeta{
			Key:   "seed_version",
			Value: CurrentSeedVersion,
		}
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "key"}},
			DoUpdates: clause.AssignmentColumns([]string{"value"}),
		}).Create(&versionMeta).Error; err != nil {
			return fmt.Errorf("save seed_version meta: %w", err)
		}
		return nil
	})
}
