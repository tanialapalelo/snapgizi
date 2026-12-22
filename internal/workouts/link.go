package workouts

import (
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

// Link is what a typed entry holds: maybe one YouTube video, and the rest of
// the words as the note.
type Link struct {
	VideoID      string // "" when no YouTube link was found
	StartSeconds int    // from t= or start=, 0 when there is none
	Note         string // the typed words without the link, on one line
}

// StartMinutes is the start time as "I stopped here" minutes: rounded to the
// nearest minute, at least 1, or 0 when the link has no start time.
func (l Link) StartMinutes() int {
	if l.StartSeconds <= 0 {
		return 0
	}
	return max(1, (l.StartSeconds+30)/60)
}

var (
	idPattern   = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	startFormat = regexp.MustCompile(`^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$`)
)

// ParseLink finds the first YouTube link in the text, takes the video ID and
// start time from it and leaves everything else as the note. Only the five
// link shapes of spec section 5 count; any other URL stays in the note.
func ParseLink(text string) Link {
	words := strings.Fields(text)
	link := Link{}
	rest := make([]string, 0, len(words))
	for _, w := range words {
		if link.VideoID == "" {
			if id, start, ok := parseWord(w); ok {
				link.VideoID, link.StartSeconds = id, start
				continue
			}
		}
		rest = append(rest, w)
	}
	link.Note = strings.Join(rest, " ")
	return link
}

// parseWord reads one word as a YouTube link. Only the video ID and the start
// time are kept: nothing else of the link is ever used.
func parseWord(word string) (id string, startSeconds int, ok bool) {
	raw := word
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Port() != "" || u.User != nil {
		return "", 0, false
	}
	switch strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.") {
	case "youtu.be":
		id = strings.TrimPrefix(u.Path, "/")
	case "youtube.com", "m.youtube.com":
		parts := strings.Split(strings.Trim(u.Path, "/"), "/")
		switch {
		case u.Path == "/watch":
			id = u.Query().Get("v")
		case len(parts) == 2 && (parts[0] == "shorts" || parts[0] == "live"):
			id = parts[1]
		}
	}
	if !idPattern.MatchString(id) {
		return "", 0, false
	}
	q := u.Query()
	start := q.Get("t")
	if start == "" {
		start = q.Get("start")
	}
	return id, parseStart(start), true
}

// parseStart reads 90, 90s, 1m30s or 1h2m3s as seconds; anything else is 0.
func parseStart(s string) int {
	m := startFormat.FindStringSubmatch(strings.ToLower(s))
	if s == "" || m == nil {
		return 0
	}
	n := func(v string) int {
		i, _ := strconv.Atoi(v) // digits only, or empty
		return min(i, 1<<20)
	}
	return n(m[1])*3600 + n(m[2])*60 + n(m[3])
}
