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
	fs.StringVar(&o.photos, "photos", "", "folder with meal photos: image files (one photo each) and subfolders (one meal each, up to 3 photos)")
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
	meals, err := listMeals(o.photos)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(o.out, 0o750); err != nil {
		return fmt.Errorf("create output folder: %w", err)
	}

	c := &client{baseURL: strings.TrimRight(o.baseURL, "/"), key: key, http: &http.Client{Timeout: 2 * time.Minute}}
	var cells []cell
	for _, m := range meals {
		var shots [][]byte
		loadErr := m.err
		if loadErr == nil {
			shots, loadErr = loadMeal(m.paths)
		}
		for _, model := range o.models {
			cl := cell{photo: m.name, model: model}
			if loadErr != nil {
				// A bad meal is reported; the rest of the test still runs.
				cl.runs = []run{{err: loadErr}}
				cells = append(cells, cl)
				continue
			}
			for n := 1; n <= o.runs; n++ {
				resp, err := c.scan(ctx, model, shots)
				if len(resp.Raw) > 0 {
					if serr := saveRaw(o.out, model, m.stem, n, resp.Raw); serr != nil {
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

// maxMealPhotos is the app's limit of photos per meal (spec section 5).
const maxMealPhotos = 3

// meal is one thing to scan: a single image file, or a subfolder of images.
// err is set when the meal cannot be scanned (for example too many photos).
type meal struct {
	name  string // key for labels, report, recognition.csv: file name or subfolder name
	stem  string // name for raw response files
	paths []string
	err   error
}

func isImage(name string) bool {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".jpg", ".jpeg", ".png":
		return true
	}
	return false
}

// listMeals reads the photos folder: each image file is a one-photo meal, each
// subfolder is one meal made of its images (sorted by name, at most 3).
func listMeals(dir string) ([]meal, error) {
	entries, err := os.ReadDir(dir) // sorted by name
	if err != nil {
		return nil, fmt.Errorf("read photos folder: %w", err)
	}
	var meals []meal
	for _, e := range entries {
		path := filepath.Join(dir, e.Name())
		switch {
		case e.IsDir():
			meals = append(meals, folderMeal(e.Name(), path))
		case isImage(e.Name()):
			meals = append(meals, meal{name: e.Name(), stem: strings.TrimSuffix(e.Name(), filepath.Ext(e.Name())), paths: []string{path}})
		}
	}
	if len(meals) == 0 {
		return nil, fmt.Errorf("no .jpg, .jpeg or .png photos or meal subfolders in %s", dir)
	}
	return meals, nil
}

func folderMeal(name, path string) meal {
	m := meal{name: name, stem: name}
	files, err := os.ReadDir(path)
	if err != nil {
		m.err = fmt.Errorf("read meal folder %s: %w", name, err)
		return m
	}
	for _, f := range files {
		if !f.IsDir() && isImage(f.Name()) {
			m.paths = append(m.paths, filepath.Join(path, f.Name()))
		}
	}
	switch {
	case len(m.paths) == 0:
		m.err = fmt.Errorf("meal folder %s has no .jpg, .jpeg or .png photos", name)
	case len(m.paths) > maxMealPhotos:
		m.err = fmt.Errorf("meal folder %s has %d photos; at most %d are allowed", name, len(m.paths), maxMealPhotos)
	}
	return m
}
