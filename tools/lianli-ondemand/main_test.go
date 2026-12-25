package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCacheHitDoesNotHitBackend(t *testing.T) {
	p := &proxy{cache: map[string][]byte{"/api/tags": []byte(`{"models":[]}`)}}
	req := httptest.NewRequest(http.MethodGet, "/api/tags", nil)
	rec := httptest.NewRecorder()
	p.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Body.String() != `{"models":[]}` {
		t.Fatalf("unexpected response: %d %s", rec.Code, rec.Body.String())
	}
}
