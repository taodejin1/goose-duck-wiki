package middleware

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

const VisitorIDKey = "visitor_id"

var visitorIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{8,64}$`)

func OptionalVisitor() gin.HandlerFunc {
	return func(c *gin.Context) {
		vid := strings.TrimSpace(c.GetHeader("X-Visitor-Id"))
		if visitorIDPattern.MatchString(vid) {
			c.Set(VisitorIDKey, vid)
		}
		c.Next()
	}
}

func RequireVisitor() gin.HandlerFunc {
	return func(c *gin.Context) {
		vid := strings.TrimSpace(c.GetHeader("X-Visitor-Id"))
		if !visitorIDPattern.MatchString(vid) {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{
				"error": "无效或缺少设备标识 X-Visitor-Id",
			})
			return
		}
		c.Set(VisitorIDKey, vid)
		c.Next()
	}
}

func GetVisitorID(c *gin.Context) string {
	val, ok := c.Get(VisitorIDKey)
	if !ok {
		return ""
	}
	vid, _ := val.(string)
	return vid
}
