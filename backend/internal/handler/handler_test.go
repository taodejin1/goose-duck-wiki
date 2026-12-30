package handler_test

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"

	"goose-duck-wiki/backend/internal/config"
	"goose-duck-wiki/backend/internal/db"
	"goose-duck-wiki/backend/internal/model"
	"goose-duck-wiki/backend/internal/router"
	"goose-duck-wiki/backend/internal/seed"
)

const testAdminToken = "secret-test-token"

type testEnv struct {
	engine *gin.Engine
	db     *gorm.DB
	dir    string
}

func setupTestEnv(t *testing.T) testEnv {
	t.Helper()
	gin.SetMode(gin.TestMode)

	dir := t.TempDir()
	database, err := db.Init(filepath.Join(dir, "test.db"))
	if err != nil {
		t.Fatalf("init db: %v", err)
	}
	if err := seed.SyncSeedData(database); err != nil {
		t.Fatalf("seed db: %v", err)
	}
	// Verify seed sync is idempotent on repeated call.
	if err := seed.SyncSeedData(database); err != nil {
		t.Fatalf("seed db second call: %v", err)
	}

	uploadDir := filepath.Join(dir, "uploads")
	cfg := config.Config{
		Port:       "8080",
		DBPath:     filepath.Join(dir, "test.db"),
		UploadDir:  uploadDir,
		AdminToken: testAdminToken,
		CORSOrigin: "*",
	}
	return testEnv{
		engine: router.New(database, cfg),
		db:     database,
		dir:    dir,
	}
}

func doJSON(t *testing.T, engine *gin.Engine, method, path string, body any, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	var reader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		reader = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, reader)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)
	return w
}

type listResponse struct {
	Items         []model.RoleDTO `json:"items"`
	Total         int             `json:"total"`
	FavoriteTotal int             `json:"favorite_total"`
}

func TestSeedAndListFilters(t *testing.T) {
	env := setupTestEnv(t)

	// Health check
	w := doJSON(t, env.engine, http.MethodGet, "/api/health", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 health, got %d", w.Code)
	}

	// All 86 seeded roles with baseline pro ratings & tier metadata
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 list roles, got %d: %s", w.Code, w.Body.String())
	}
	var all listResponse
	if err := json.Unmarshal(w.Body.Bytes(), &all); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	if all.Total != 86 || len(all.Items) != 86 {
		t.Fatalf("expected 86 seeded roles, got total=%d len=%d", all.Total, len(all.Items))
	}
	for _, item := range all.Items {
		if item.AvgRating <= 0 || item.RatingCount != 5 || item.Tier == "" || item.ProComment == "" {
			t.Fatalf("role %s missing pro baseline: avg=%v count=%d tier=%q comment=%q",
				item.Slug, item.AvgRating, item.RatingCount, item.Tier, item.ProComment)
		}
	}

	// Faction filter
	for faction, want := range map[string]int{"goose": 35, "duck": 39, "neutral": 12} {
		w = doJSON(t, env.engine, http.MethodGet, "/api/roles?faction="+faction, nil, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("faction %s expected 200, got %d", faction, w.Code)
		}
		var res listResponse
		_ = json.Unmarshal(w.Body.Bytes(), &res)
		if res.Total != want {
			t.Fatalf("faction %s expected %d roles, got %d", faction, want, res.Total)
		}
	}

	// Invalid faction returns 400
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?faction=alien", nil, nil)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid faction, got %d", w.Code)
	}

	// Tier filter & validation
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?tier=t0", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 tier=t0, got %d", w.Code)
	}
	var t0Res listResponse
	_ = json.Unmarshal(w.Body.Bytes(), &t0Res)
	if t0Res.Total == 0 {
		t.Fatalf("expected non-empty T0 tier list")
	}
	for _, item := range t0Res.Items {
		if item.Tier != "T0" {
			t.Fatalf("expected tier T0, got %s for %s", item.Tier, item.Slug)
		}
	}
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?tier=invalid", nil, nil)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid tier, got %d", w.Code)
	}

	// Keyword search
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?q=canadian", nil, nil)
	var searchRes listResponse
	_ = json.Unmarshal(w.Body.Bytes(), &searchRes)
	if searchRes.Total != 1 || searchRes.Items[0].Slug != "canadian-goose" {
		t.Fatalf("expected canadian-goose in search result, got %+v", searchRes.Items)
	}

	// Get by slug including latest 2026 additions
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles/cuckoo", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 get by slug cuckoo, got %d", w.Code)
	}
	var cuckoo model.RoleDTO
	_ = json.Unmarshal(w.Body.Bytes(), &cuckoo)
	if cuckoo.Name != "布谷鸟" || cuckoo.Faction != "neutral" || cuckoo.Tier != "T0" || cuckoo.AvgRating != 4.8 || cuckoo.RatingCount != 5 {
		t.Fatalf("unexpected cuckoo payload: %+v", cuckoo)
	}

	for _, slug := range []string{"magpie", "swordsman", "witch-doctor", "lucid-dreamer", "wereduck"} {
		w = doJSON(t, env.engine, http.MethodGet, "/api/roles/"+slug, nil, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 get by slug %s, got %d", slug, w.Code)
		}
	}

	w = doJSON(t, env.engine, http.MethodGet, "/api/roles/grandpa", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 get by slug grandpa, got %d", w.Code)
	}
	var detail model.RoleDTO
	_ = json.Unmarshal(w.Body.Bytes(), &detail)
	if detail.Name != "爷爷" {
		t.Fatalf("expected 爷爷, got %s", detail.Name)
	}
}

func TestRatingAndFavorites(t *testing.T) {
	env := setupTestEnv(t)
	v1 := map[string]string{"X-Visitor-Id": "visitor-0001"}
	v2 := map[string]string{"X-Visitor-Id": "visitor-0002"}

	// Missing visitor ID rejected on write
	w := doJSON(t, env.engine, http.MethodPut, "/api/roles/sheriff/rating", map[string]int{"score": 5}, nil)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 without visitor id, got %d", w.Code)
	}

	// Invalid score rejected
	w = doJSON(t, env.engine, http.MethodPut, "/api/roles/sheriff/rating", map[string]int{"score": 6}, v1)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for score 6, got %d", w.Code)
	}

	// Sheriff starts with 5 pro ratings summing to 24 (avg 4.8)
	// v1 rates 1 -> (24+1)/6 = 4.17, count 6
	w = doJSON(t, env.engine, http.MethodPut, "/api/roles/sheriff/rating", map[string]int{"score": 1}, v1)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 rating upsert, got %d: %s", w.Code, w.Body.String())
	}
	var dto model.RoleDTO
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if dto.AvgRating != 4.17 || dto.RatingCount != 6 || dto.MyRating == nil || *dto.MyRating != 1 {
		t.Fatalf("unexpected after v1=1: %+v", dto)
	}

	// Overwrite by v1 to 5 keeps count 6 -> (24+5)/6 = 4.83
	w = doJSON(t, env.engine, http.MethodPut, "/api/roles/sheriff/rating", map[string]int{"score": 5}, v1)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if dto.AvgRating != 4.83 || dto.RatingCount != 6 || dto.MyRating == nil || *dto.MyRating != 5 {
		t.Fatalf("unexpected after v1=5: %+v", dto)
	}

	// Second visitor rates 3 -> (24+5+3)/7 = 4.57, count 7
	w = doJSON(t, env.engine, http.MethodPut, "/api/roles/sheriff/rating", map[string]int{"score": 3}, v2)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if dto.AvgRating != 4.57 || dto.RatingCount != 7 || dto.MyRating == nil || *dto.MyRating != 3 {
		t.Fatalf("unexpected after v2=3: %+v", dto)
	}

	// Delete v1 rating -> (24+3)/6 = 4.5, count 6
	w = doJSON(t, env.engine, http.MethodDelete, "/api/roles/sheriff/rating", nil, v1)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if dto.AvgRating != 4.5 || dto.RatingCount != 6 || dto.MyRating != nil {
		t.Fatalf("unexpected after deleting v1 rating: %+v", dto)
	}

	// Idempotent favorite
	w = doJSON(t, env.engine, http.MethodPost, "/api/roles/pelican/favorite", nil, v1)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if !dto.IsFavorited || dto.FavoriteCount != 1 {
		t.Fatalf("expected favorited count 1, got %+v", dto)
	}
	w = doJSON(t, env.engine, http.MethodPost, "/api/roles/pelican/favorite", nil, v1)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if !dto.IsFavorited || dto.FavoriteCount != 1 {
		t.Fatalf("expected idempotent favorited count 1, got %+v", dto)
	}

	// List favorites filter & sort
	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?favorites=true", nil, v1)
	var favList listResponse
	_ = json.Unmarshal(w.Body.Bytes(), &favList)
	if favList.Total != 1 || favList.FavoriteTotal != 1 || favList.Items[0].Slug != "pelican" {
		t.Fatalf("unexpected favorites list: %+v", favList)
	}

	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?sort=rating_desc", nil, v1)
	var sortedByRating listResponse
	_ = json.Unmarshal(w.Body.Bytes(), &sortedByRating)
	if sortedByRating.Items[0].AvgRating != 5 {
		t.Fatalf("expected 5.0 role first by rating_desc, got %s (%v)", sortedByRating.Items[0].Slug, sortedByRating.Items[0].AvgRating)
	}

	w = doJSON(t, env.engine, http.MethodGet, "/api/roles?sort=favorite_desc", nil, v1)
	var sortedByFav listResponse
	_ = json.Unmarshal(w.Body.Bytes(), &sortedByFav)
	if sortedByFav.Items[0].Slug != "pelican" {
		t.Fatalf("expected pelican first by favorite_desc, got %s", sortedByFav.Items[0].Slug)
	}

	// Remove favorite
	w = doJSON(t, env.engine, http.MethodDelete, "/api/roles/pelican/favorite", nil, v1)
	_ = json.Unmarshal(w.Body.Bytes(), &dto)
	if dto.IsFavorited || dto.FavoriteCount != 0 {
		t.Fatalf("expected unfavorited count 0, got %+v", dto)
	}
}

func TestAdminAuthCRUDAndUpload(t *testing.T) {
	env := setupTestEnv(t)
	adminHeaders := map[string]string{"X-Admin-Token": testAdminToken}
	badHeaders := map[string]string{"X-Admin-Token": "wrong-token"}
	visitorHeaders := map[string]string{"X-Visitor-Id": "visitor-admin-1"}

	// Unauthorized access returns 401
	if w := doJSON(t, env.engine, http.MethodGet, "/api/admin/verify", nil, nil); w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", w.Code)
	}
	if w := doJSON(t, env.engine, http.MethodGet, "/api/admin/verify", nil, badHeaders); w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 with bad token, got %d", w.Code)
	}
	if w := doJSON(t, env.engine, http.MethodGet, "/api/admin/verify", nil, adminHeaders); w.Code != http.StatusOK {
		t.Fatalf("expected 200 with valid token, got %d", w.Code)
	}

	// Create role with tier & pro_comment
	createPayload := map[string]any{
		"slug":          "mimic-test",
		"name":          "模仿测试鹅",
		"english_name":  "Mimic Test",
		"faction":       "goose",
		"tier":          "T1",
		"pro_comment":   "测试高玩评价",
		"tags":          []string{"测试", "信息位"},
		"avatar_url":    "",
		"summary":       "用于集成测试的临时角色。",
		"skill_detail":  "测试技能说明。",
		"win_condition": "测试获胜条件。",
		"tips":          "测试技巧。",
	}
	w := doJSON(t, env.engine, http.MethodPost, "/api/admin/roles", createPayload, adminHeaders)
	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 create, got %d: %s", w.Code, w.Body.String())
	}
	var created model.RoleDTO
	_ = json.Unmarshal(w.Body.Bytes(), &created)
	if created.Tier != "T1" || created.ProComment != "测试高玩评价" {
		t.Fatalf("expected tier/pro_comment persisted, got %+v", created)
	}

	// Duplicate slug returns 409
	w = doJSON(t, env.engine, http.MethodPost, "/api/admin/roles", createPayload, adminHeaders)
	if w.Code != http.StatusConflict {
		t.Fatalf("expected 409 duplicate slug, got %d", w.Code)
	}

	// Add rating and favorite to verify update preserves stats and delete cascades
	doJSON(t, env.engine, http.MethodPut, "/api/roles/mimic-test/rating", map[string]int{"score": 5}, visitorHeaders)
	doJSON(t, env.engine, http.MethodPost, "/api/roles/mimic-test/favorite", nil, visitorHeaders)

	updatePayload := map[string]any{
		"slug":          "mimic-test",
		"name":          "模仿测试鹅V2",
		"english_name":  "Mimic Test V2",
		"faction":       "goose",
		"tier":          "T0",
		"pro_comment":   "更新后高玩评价",
		"tags":          []string{"测试更新"},
		"avatar_url":    "",
		"summary":       "已更新简介。",
		"skill_detail":  "已更新技能。",
		"win_condition": "已更新条件。",
		"tips":          "已更新技巧。",
	}
	w = doJSON(t, env.engine, http.MethodPut, "/api/admin/roles/mimic-test", updatePayload, adminHeaders)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 update, got %d: %s", w.Code, w.Body.String())
	}
	var updated model.RoleDTO
	_ = json.Unmarshal(w.Body.Bytes(), &updated)
	if updated.Name != "模仿测试鹅V2" || updated.Tier != "T0" || updated.ProComment != "更新后高玩评价" || updated.AvgRating != 5 || updated.RatingCount != 1 || updated.FavoriteCount != 1 {
		t.Fatalf("expected update to preserve stats and persist tier/comment, got %+v", updated)
	}

	// Delete role and ensure ratings/favorites are cleaned up
	w = doJSON(t, env.engine, http.MethodDelete, "/api/admin/roles/mimic-test", nil, adminHeaders)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 delete, got %d: %s", w.Code, w.Body.String())
	}
	var ratingCount, favCount int64
	env.db.Model(&model.RoleRating{}).Where("role_id = ?", created.ID).Count(&ratingCount)
	env.db.Model(&model.RoleFavorite{}).Where("role_id = ?", created.ID).Count(&favCount)
	if ratingCount != 0 || favCount != 0 {
		t.Fatalf("expected cascaded cleanup, got ratings=%d favs=%d", ratingCount, favCount)
	}

	// Upload valid 1x1 PNG
	pngBytes, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
	w = doUpload(t, env.engine, "avatar.png", pngBytes, testAdminToken)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 png upload, got %d: %s", w.Code, w.Body.String())
	}
	var uploadRes map[string]string
	_ = json.Unmarshal(w.Body.Bytes(), &uploadRes)
	if uploadRes["url"] == "" {
		t.Fatalf("expected upload url, got %+v", uploadRes)
	}

	// Reject non-image text upload
	w = doUpload(t, env.engine, "evil.png", []byte("not an image at all"), testAdminToken)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 invalid image upload, got %d: %s", w.Code, w.Body.String())
	}
}

func doUpload(t *testing.T, engine *gin.Engine, filename string, content []byte, token string) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("write form file: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close writer: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/admin/upload", &buf)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("X-Admin-Token", token)
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)
	return w
}
