package main

import (
	"io"
	"log"
	"net/http"
	"sync"
	"time"
)

const (
	listenAddr  = "127.0.0.1:11437"
	backendAddr = "http://127.0.0.1:11436"
	idleTimeout = 30 * time.Second
)

type proxy struct {
	mu       sync.Mutex
	lastUsed time.Time
	cache    map[string][]byte
}

func (p *proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/api/tags" || r.URL.Path == "/api/version" {
		p.mu.Lock()
		b, ok := p.cache[r.URL.Path]
		p.mu.Unlock()
		if ok {
			w.Header().Set("Content-Type", "application/json")
			w.Write(b)
			return
		}
	}
	p.mu.Lock()
	p.lastUsed = time.Now()
	p.mu.Unlock()

	req, err := http.NewRequestWithContext(r.Context(), r.Method, backendAddr+r.URL.RequestURI(), r.Body)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadGateway)
		return
	}
	req.Header = r.Header.Clone()
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		http.Error(w, "LIAN-LI backend unavailable", http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()
	for k, vv := range resp.Header {
		for _, v := range vv {
			w.Header().Add(k, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	io.Copy(w, resp.Body)
}

func main() {
	p := &proxy{lastUsed: time.Now(), cache: make(map[string][]byte)}
	log.Printf("lianli-ondemand listening on %s -> %s (idle=%s)", listenAddr, backendAddr, idleTimeout)
	log.Fatal(http.ListenAndServe(listenAddr, p))
}
