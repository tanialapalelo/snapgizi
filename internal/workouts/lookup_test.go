package workouts

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

func TestOEmbedBuildsTheRequestFromTheVideoIDOnly(t *testing.T) {
	recorded, err := os.ReadFile("../../testdata/ai-fixtures/workout-video-oembed.json")
	if err != nil {
		t.Fatal(err)
	}
	var gotQuery string
	var calls int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		gotQuery = r.URL.RawQuery
		_, _ = w.Write(recorded)
	}))
	defer srv.Close()
	o := NewOEmbed(srv.Client())
	o.baseURL = srv.URL

	// A link with extra parameters and a note: only the ID may leave the server.
	link := ParseLink("https://www.youtube.com/watch?v=wKMy9FEpOhw&list=PRIVATE&si=TRACK&t=90 my own words")
	v, err := o.Video(context.Background(), link.VideoID)
	if err != nil {
		t.Fatal(err)
	}
	const want = "format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DwKMy9FEpOhw"
	if gotQuery != want || calls != 1 {
		t.Errorf("request query = %q (%d calls), want %q", gotQuery, calls, want)
	}
	if v.Title != "30 Min CALISTHENICS WORKOUT | No Equipment | DAY 1" || v.Channel != "Tom Peto Training" {
		t.Errorf("video = %+v, want the recorded title and channel", v)
	}
}

func TestOEmbedRefusesAnythingButAVideoID(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Error("a request was made")
	}))
	defer srv.Close()
	o := NewOEmbed(srv.Client())
	o.baseURL = srv.URL
	for _, id := range []string{"", "https://evil.example/x", "short", "wKMy9FEpOhw&x=1"} {
		if _, err := o.Video(context.Background(), id); err == nil {
			t.Errorf("Video(%q) did not fail", id)
		}
	}
}

func TestOEmbedFailureStatusIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "gone", http.StatusNotFound)
	}))
	defer srv.Close()
	o := NewOEmbed(srv.Client())
	o.baseURL = srv.URL
	if _, err := o.Video(context.Background(), "wKMy9FEpOhw"); err == nil {
		t.Error("a 404 was not an error")
	}
}
