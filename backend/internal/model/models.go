package model

import (
	"encoding/json"
	"strings"
	"time"
)

const (
	FactionGoose   = "goose"
	FactionDuck    = "duck"
	FactionNeutral = "neutral"
)

type AppMeta struct {
	Key   string `gorm:"primaryKey;size:64"`
	Value string `gorm:"size:255;not null"`
}

type Role struct {
	ID            uint      `gorm:"primaryKey" json:"id"`
	Slug          string    `gorm:"size:80;uniqueIndex;not null" json:"slug"`
	Name          string    `gorm:"size:80;not null" json:"name"`
	EnglishName   string    `gorm:"size:80" json:"english_name"`
	Faction       string    `gorm:"size:20;index;not null" json:"faction"`
	Tier          string    `gorm:"size:16;index;not null;default:''" json:"tier"`
	ProComment    string    `gorm:"type:text;not null;default:''" json:"pro_comment"`
	Tags          string    `gorm:"type:text;not null;default:'[]'" json:"-"`
	AvatarURL     string    `gorm:"size:500" json:"avatar_url"`
	Summary       string    `gorm:"type:text;not null" json:"summary"`
	SkillDetail   string    `gorm:"type:text;not null" json:"skill_detail"`
	WinCondition  string    `gorm:"type:text;not null" json:"win_condition"`
	Tips          string    `gorm:"type:text" json:"tips"`
	AvgRating     float64   `gorm:"not null;default:0" json:"avg_rating"`
	RatingCount   int       `gorm:"not null;default:0" json:"rating_count"`
	FavoriteCount int       `gorm:"not null;default:0" json:"favorite_count"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type RoleRating struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	RoleID    uint      `gorm:"not null;uniqueIndex:idx_rating_role_visitor;index" json:"role_id"`
	VisitorID string    `gorm:"size:64;not null;uniqueIndex:idx_rating_role_visitor;index" json:"visitor_id"`
	Score     int       `gorm:"not null" json:"score"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
	Role      Role      `gorm:"foreignKey:RoleID;constraint:OnDelete:CASCADE;" json:"-"`
}

type RoleFavorite struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	RoleID    uint      `gorm:"not null;uniqueIndex:idx_fav_role_visitor;index" json:"role_id"`
	VisitorID string    `gorm:"size:64;not null;uniqueIndex:idx_fav_role_visitor;index" json:"visitor_id"`
	CreatedAt time.Time `json:"created_at"`
	Role      Role      `gorm:"foreignKey:RoleID;constraint:OnDelete:CASCADE;" json:"-"`
}

type RoleDTO struct {
	ID            uint      `json:"id"`
	Slug          string    `json:"slug"`
	Name          string    `json:"name"`
	EnglishName   string    `json:"english_name"`
	Faction       string    `json:"faction"`
	Tier          string    `json:"tier"`
	ProComment    string    `json:"pro_comment"`
	Tags          []string  `json:"tags"`
	AvatarURL     string    `json:"avatar_url"`
	Summary       string    `json:"summary"`
	SkillDetail   string    `json:"skill_detail"`
	WinCondition  string    `json:"win_condition"`
	Tips          string    `json:"tips"`
	AvgRating     float64   `json:"avg_rating"`
	RatingCount   int       `json:"rating_count"`
	FavoriteCount int       `json:"favorite_count"`
	MyRating      *int      `json:"my_rating"`
	IsFavorited   bool      `json:"is_favorited"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

func IsValidFaction(faction string) bool {
	switch faction {
	case FactionGoose, FactionDuck, FactionNeutral:
		return true
	default:
		return false
	}
}

func IsValidTier(tier string) bool {
	switch tier {
	case "", "T0", "T1", "T2", "T3":
		return true
	default:
		return false
	}
}

func ParseTags(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return []string{}
	}
	var tags []string
	if err := json.Unmarshal([]byte(raw), &tags); err != nil {
		return []string{}
	}
	if tags == nil {
		return []string{}
	}
	return tags
}

func MarshalTags(tags []string) string {
	cleaned := make([]string, 0, len(tags))
	seen := make(map[string]struct{}, len(tags))
	for _, t := range tags {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		if _, ok := seen[t]; ok {
			continue
		}
		seen[t] = struct{}{}
		cleaned = append(cleaned, t)
	}
	b, err := json.Marshal(cleaned)
	if err != nil {
		return "[]"
	}
	return string(b)
}

func ToDTO(role Role, myRating *int, isFavorited bool) RoleDTO {
	return RoleDTO{
		ID:            role.ID,
		Slug:          role.Slug,
		Name:          role.Name,
		EnglishName:   role.EnglishName,
		Faction:       role.Faction,
		Tier:          role.Tier,
		ProComment:    role.ProComment,
		Tags:          ParseTags(role.Tags),
		AvatarURL:     role.AvatarURL,
		Summary:       role.Summary,
		SkillDetail:   role.SkillDetail,
		WinCondition:  role.WinCondition,
		Tips:          role.Tips,
		AvgRating:     role.AvgRating,
		RatingCount:   role.RatingCount,
		FavoriteCount: role.FavoriteCount,
		MyRating:      myRating,
		IsFavorited:   isFavorited,
		CreatedAt:     role.CreatedAt,
		UpdatedAt:     role.UpdatedAt,
	}
}
