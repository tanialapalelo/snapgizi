package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// price is USD per million tokens.
type price struct{ in, out float64 }

func (p price) cost(u usage) float64 {
	return (float64(u.InputTokens)*p.in + float64(u.OutputTokens)*p.out) / 1e6
}

// label is the number printed on packaging or a published menu.
type label struct {
	kcal     float64
	proteinG float64
}

// run is one scan of one meal; err is set when the call or parsing failed.
type run struct {
	result scanResult
	cost   float64
	err    error
}

// cell is all runs of one meal (photo is its name: the file name or the subfolder name) with one model.
type cell struct {
	photo string
	model string
	runs  []run
}

func (c cell) okRuns() []run {
	var ok []run
	for _, r := range c.runs {
		if r.err == nil {
			ok = append(ok, r)
		}
	}
	return ok
}

func (c cell) kcals() []int {
	var out []int
	for _, r := range c.okRuns() {
		out = append(out, r.result.totalKcal())
	}
	return out
}

// spread is max − min of the kcal across runs, and that as a percentage of the mean.
func spread(kcals []int) (abs int, pct float64) {
	if len(kcals) == 0 {
		return 0, 0
	}
	lo, hi, sum := kcals[0], kcals[0], 0
	for _, k := range kcals {
		lo, hi, sum = min(lo, k), max(hi, k), sum+k
	}
	mean := float64(sum) / float64(len(kcals))
	if mean == 0 {
		return hi - lo, 0
	}
	return hi - lo, float64(hi-lo) / mean * 100
}

func mean(values []float64) float64 {
	if len(values) == 0 {
		return 0
	}
	sum := 0.0
	for _, v := range values {
		sum += v
	}
	return sum / float64(len(values))
}

// errorPct is how far the mean of the runs is from the printed value, in percent of that value.
func errorPct(estimates []float64, printed float64) float64 {
	if printed == 0 || len(estimates) == 0 {
		return 0
	}
	diff := mean(estimates) - printed
	if diff < 0 {
		diff = -diff
	}
	return diff / printed * 100
}

func (c cell) meanOf(f func(scanResult) float64) []float64 {
	var out []float64
	for _, r := range c.okRuns() {
		out = append(out, f(r.result))
	}
	return out
}

// itemNames lists the distinct item names seen across runs, in first-seen order.
func (c cell) itemNames() []string {
	seen := map[string]bool{}
	var names []string
	for _, r := range c.okRuns() {
		for _, it := range r.result.Items {
			if !seen[it.Name] {
				seen[it.Name] = true
				names = append(names, it.Name)
			}
		}
	}
	return names
}

// writeReport prints the per-photo table and the per-model summary.
func writeReport(w io.Writer, cells []cell, labels map[string]label, models []string) {
	for _, c := range cells {
		_, _ = fmt.Fprintf(w, "%s | %s\n", c.photo, c.model)
		for i, r := range c.runs {
			if r.err != nil {
				_, _ = fmt.Fprintf(w, "  run %d: failed: %v\n", i+1, r.err)
			}
		}
		_, _ = fmt.Fprintf(w, "  items: %s\n", strings.Join(c.itemNames(), ", "))
		kcals := c.kcals()
		abs, pct := spread(kcals)
		_, _ = fmt.Fprintf(w, "  kcal per run: %v  spread: %d kcal (%.1f%% of mean)\n", kcals, abs, pct)
		if l, ok := labels[c.photo]; ok && len(kcals) > 0 {
			kcalErr := errorPct(c.meanOf(func(s scanResult) float64 { return float64(s.totalKcal()) }), l.kcal)
			proteinErr := errorPct(c.meanOf(scanResult.totalProteinG), l.proteinG)
			_, _ = fmt.Fprintf(w, "  vs label (%.0f kcal, %.1f g protein): kcal error %.1f%%, protein error %.1f%%\n", l.kcal, l.proteinG, kcalErr, proteinErr)
		}
	}
	_, _ = fmt.Fprintln(w, "\nSummary per model")
	for _, model := range models {
		var spreads, errs, costs []float64
		for _, c := range cells {
			if c.model != model {
				continue
			}
			if ok := c.okRuns(); len(ok) > 0 {
				_, pct := spread(c.kcals())
				spreads = append(spreads, pct)
				if l, has := labels[c.photo]; has {
					errs = append(errs, errorPct(c.meanOf(func(s scanResult) float64 { return float64(s.totalKcal()) }), l.kcal))
				}
			}
			for _, r := range c.okRuns() {
				costs = append(costs, r.cost)
			}
		}
		_, _ = fmt.Fprintf(w, "%s: average spread %.1f%%, average labelled error %s, average cost per scan $%.4f\n",
			model, mean(spreads), labelledErr(errs), mean(costs))
	}
}

func labelledErr(errs []float64) string {
	if len(errs) == 0 {
		return "n/a (no labelled photos)"
	}
	return fmt.Sprintf("%.1f%%", mean(errs))
}

// writeRecognitionCSV writes the sheet the maintainer fills in by hand: one row per item name.
func writeRecognitionCSV(path string, cells []cell) error {
	f, err := os.Create(path) //nolint:gosec // path is under the maintainer's chosen output folder
	if err != nil {
		return fmt.Errorf("create recognition.csv: %w", err)
	}
	defer func() { _ = f.Close() }()
	cw := csv.NewWriter(f)
	_ = cw.Write([]string{"photo", "model", "item name", "correct"})
	for _, c := range cells {
		for _, name := range c.itemNames() {
			_ = cw.Write([]string{c.photo, c.model, name, ""})
		}
	}
	cw.Flush()
	if err := cw.Error(); err != nil {
		return fmt.Errorf("write recognition.csv: %w", err)
	}
	return nil
}

// saveRaw keeps the raw API body of a run, so good ones can become fixtures.
func saveRaw(dir, model, stem string, n int, raw []byte) error {
	d := filepath.Join(dir, "raw", model)
	if err := os.MkdirAll(d, 0o750); err != nil {
		return fmt.Errorf("create raw dir: %w", err)
	}
	name := fmt.Sprintf("%s-run%d.json", stem, n)
	if err := os.WriteFile(filepath.Join(d, name), indent(raw), 0o600); err != nil {
		return fmt.Errorf("write raw response: %w", err)
	}
	return nil
}

func indent(raw []byte) []byte {
	var v any
	if json.Unmarshal(raw, &v) != nil {
		return raw
	}
	out, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return raw
	}
	return out
}

// readLabels parses `file,kcal,protein_g`; a header row is optional.
func readLabels(path string) (map[string]label, error) {
	f, err := os.Open(path) //nolint:gosec // path is a flag from the maintainer
	if err != nil {
		return nil, fmt.Errorf("open labels: %w", err)
	}
	defer func() { _ = f.Close() }()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return nil, fmt.Errorf("read labels: %w", err)
	}
	labels := map[string]label{}
	for i, row := range rows {
		if len(row) != 3 {
			return nil, fmt.Errorf("labels row %d: want file,kcal,protein_g", i+1)
		}
		kcal, kerr := strconv.ParseFloat(strings.TrimSpace(row[1]), 64)
		protein, perr := strconv.ParseFloat(strings.TrimSpace(row[2]), 64)
		if kerr != nil || perr != nil {
			if i == 0 {
				continue // header
			}
			return nil, fmt.Errorf("labels row %d: kcal and protein_g must be numbers", i+1)
		}
		labels[strings.TrimSpace(row[0])] = label{kcal: kcal, proteinG: protein}
	}
	return labels, nil
}
