package workouts

import "testing"

func TestParseLink(t *testing.T) {
	const id = "wKMy9FEpOhw"
	tests := []struct {
		name      string
		text      string
		wantID    string
		wantStart int // seconds, 0 for none
		wantNote  string
	}{
		{"watch", "https://www.youtube.com/watch?v=" + id, id, 0, ""},
		{"watch without www", "https://youtube.com/watch?v=" + id, id, 0, ""},
		{"mobile", "https://m.youtube.com/watch?v=" + id, id, 0, ""},
		{"short link", "https://youtu.be/" + id, id, 0, ""},
		{"shorts", "https://www.youtube.com/shorts/" + id, id, 0, ""},
		{"live", "https://www.youtube.com/live/" + id, id, 0, ""},
		{"extra params", "https://www.youtube.com/watch?feature=share&v=" + id + "&list=PL1", id, 0, ""},
		{"t=90", "https://youtu.be/" + id + "?t=90", id, 90, ""},
		{"t=90s", "https://youtu.be/" + id + "?t=90s", id, 90, ""},
		{"t=1m30s", "https://youtu.be/" + id + "?t=1m30s", id, 90, ""},
		{"t=1h2m3s", "https://youtu.be/" + id + "?t=1h2m3s", id, 3723, ""},
		{"t on watch", "https://www.youtube.com/watch?v=" + id + "&t=45s", id, 45, ""},
		{"start param", "https://www.youtube.com/watch?v=" + id + "&start=120", id, 120, ""},
		{"nonsense t", "https://youtu.be/" + id + "?t=soon", id, 0, ""},
		{"note after", "https://youtu.be/" + id + " low impact, skipped the jumps", id, 0, "low impact, skipped the jumps"},
		{"note before", "low impact https://youtu.be/" + id + "?t=1m30s skipped jumps", id, 90, "low impact skipped jumps"},
		{"no scheme", "youtu.be/" + id, id, 0, ""},
		{"other site", "https://vimeo.com/123456 swimming", "", 0, "https://vimeo.com/123456 swimming"},
		{"lookalike host", "https://youtube.com.evil.example/watch?v=" + id, "", 0, "https://youtube.com.evil.example/watch?v=" + id},
		{"bad id", "https://youtu.be/short", "", 0, "https://youtu.be/short"},
		{"plain words", "  swimming   30 laps ", "", 0, "swimming 30 laps"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := ParseLink(tt.text)
			if got.VideoID != tt.wantID || got.StartSeconds != tt.wantStart || got.Note != tt.wantNote {
				t.Errorf("ParseLink(%q) = %+v, want id %q start %d note %q", tt.text, got, tt.wantID, tt.wantStart, tt.wantNote)
			}
		})
	}
}

func TestLinkMinutesRoundsToTheNearestMinuteAtLeastOne(t *testing.T) {
	for seconds, want := range map[int]int{0: 0, 10: 1, 29: 1, 89: 1, 90: 2, 150: 3, 3723: 62} {
		if got := (Link{StartSeconds: seconds}).StartMinutes(); got != want {
			t.Errorf("%d s = %d min, want %d", seconds, got, want)
		}
	}
}
