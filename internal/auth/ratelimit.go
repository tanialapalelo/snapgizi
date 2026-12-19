package auth

import (
	"sync"
	"time"
)

// limiter counts attempts per key in fixed windows. It lives in memory: the
// app is a single instance, and a restart resetting the counts is acceptable.
type limiter struct {
	mu      sync.Mutex
	limit   int
	window  time.Duration
	entries map[string]*window
}

type window struct {
	start time.Time
	count int
}

func newLimiter(limit int, w time.Duration) *limiter {
	return &limiter{limit: limit, window: w, entries: map[string]*window{}}
}

// allow records one attempt for key and reports whether it is within the limit.
func (l *limiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	// Drop expired windows so the map cannot grow without bound.
	for k, w := range l.entries {
		if now.Sub(w.start) >= l.window {
			delete(l.entries, k)
		}
	}
	w, ok := l.entries[key]
	if !ok {
		w = &window{start: now}
		l.entries[key] = w
	}
	w.count++
	return w.count <= l.limit
}
