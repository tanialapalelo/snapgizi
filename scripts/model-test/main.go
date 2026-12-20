// Command model-test sends meal photos to two Claude models several times each
// and writes a report, so the maintainer can pick the model for the scan (ticket #1).
// It runs on a laptop with a local API key; CI never calls the API.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

func main() {
	if err := runTest(context.Background(), os.Args[1:], os.Getenv, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "model-test:", err)
		os.Exit(1)
	}
}

type options struct {
	photos, labels, out string
	runs                int
	models              []string
	prices              map[string]price
	baseURL             string
}

func parseFlags(args []string) (options, error) {
	fs := flag.NewFlagSet("model-test", flag.ContinueOnError)
	var o options
	fs.StringVar(&o.photos, "photos", "", "folder with meal photos (JPEG or PNG)")
	fs.StringVar(&o.labels, "labels", "", "optional CSV with file,kcal,protein_g for labelled foods")
	fs.StringVar(&o.out, "out", "scripts/model-test/results", "folder for the report, recognition.csv and raw responses")
	fs.IntVar(&o.runs, "runs", 3, "runs per photo per model")
	haiku := fs.String("haiku", "claude-haiku-5-5", "model ID of the small model")
	sonnet := fs.String("sonnet", "claude-sonnet-5-5", "model ID of the large model")
	// Prices change: check them on the Anthropic pricing page and override if they differ.
	haikuIn := fs.Float64("haiku-in", 1, "USD per million input tokens, small model")
	haikuOut := fs.Float64("haiku-out", 5, "USD per million output tokens, small model")
	sonnetIn := fs.Float64("sonnet-in", 3, "USD per million input tokens, large model")
	sonnetOut := fs.Float64("sonnet-out", 15, "USD per million output tokens, large model")
	fs.StringVar(&o.baseURL, "base-url", "https://api.anthropic.com", "API base URL (tests point this at a fake server)")
	if err := fs.Parse(args); err != nil {
		return o, fmt.Errorf("parse flags: %w", err)
	}
	if o.photos == "" {
		return o, errors.New("-photos is required")
	}
	if o.runs < 1 {
		return o, errors.New("-runs must be at least 1")
	}
	o.models = []string{*haiku, *sonnet}
	o.prices = map[string]price{*haiku: {*haikuIn, *haikuOut}, *sonnet: {*sonnetIn, *sonnetOut}}
	return o, nil
}

func runTest(ctx context.Context, args []string, getenv func(string) string, stdout io.Writer) error {
	o, err := parseFlags(args)
	if err != nil {
		return err
	}
	key := getenv("ANTHROPIC_API_KEY")
	if key == "" {
		return errors.New("set ANTHROPIC_API_KEY in your environment")
	}
	var labels map[string]label
	if o.labels != "" {
		if labels, err = readLabels(o.labels); err != nil {
			return err
		}
	}
	photos, err := listPhotos(o.photos)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(o.out, 0o750); err != nil {
		return fmt.Errorf("create output folder: %w", err)
	}

	c := &client{baseURL: strings.TrimRight(o.baseURL, "/"), key: key, http: &http.Client{Timeout: 2 * time.Minute}}
	var cells []cell
	for _, photo := range photos {
		jpegPhoto, err := loadPhoto(filepath.Join(o.photos, photo))
		if err != nil {
			return err
		}
		for _, model := range o.models {
			cl := cell{photo: photo, model: model}
			for n := 1; n <= o.runs; n++ {
				resp, err := c.scan(ctx, model, jpegPhoto)
				if len(resp.Raw) > 0 {
					if serr := saveRaw(o.out, model, photo, n, resp.Raw); serr != nil {
						return serr
					}
				}
				cl.runs = append(cl.runs, run{result: resp.Result, cost: o.prices[model].cost(resp.Usage), err: err})
			}
			cells = append(cells, cl)
		}
	}

	var report strings.Builder
	writeReport(&report, cells, labels, o.models)
	if err := os.WriteFile(filepath.Join(o.out, "report.txt"), []byte(report.String()), 0o600); err != nil {
		return fmt.Errorf("write report: %w", err)
	}
	if err := writeRecognitionCSV(filepath.Join(o.out, "recognition.csv"), cells); err != nil {
		return err
	}
	_, _ = io.WriteString(stdout, report.String())
	return nil
}

func listPhotos(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read photos folder: %w", err)
	}
	var photos []string
	for _, e := range entries {
		switch strings.ToLower(filepath.Ext(e.Name())) {
		case ".jpg", ".jpeg", ".png":
			photos = append(photos, e.Name())
		}
	}
	sort.Strings(photos)
	if len(photos) == 0 {
		return nil, fmt.Errorf("no .jpg, .jpeg or .png photos in %s", dir)
	}
	return photos, nil
}
