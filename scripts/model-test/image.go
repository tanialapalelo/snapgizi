package main

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png" // register the PNG decoder
	"os"
)

const (
	maxLongSide = 1600 // like the app: resize in the browser to about 1600 px
	jpegQuality = 85
)

// loadPhoto reads a JPEG or PNG and returns it resized to maxLongSide as JPEG.
func loadPhoto(path string) ([]byte, error) {
	f, err := os.Open(path) //nolint:gosec // path comes from the maintainer's own photo folder
	if err != nil {
		return nil, fmt.Errorf("open photo: %w", err)
	}
	defer func() { _ = f.Close() }()
	img, _, err := image.Decode(f)
	if err != nil {
		return nil, fmt.Errorf("decode photo %s (only JPEG and PNG are supported): %w", path, err)
	}
	return encodeResized(img)
}

func encodeResized(img image.Image) ([]byte, error) {
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, shrink(img, maxLongSide), &jpeg.Options{Quality: jpegQuality}); err != nil {
		return nil, fmt.Errorf("encode jpeg: %w", err)
	}
	return buf.Bytes(), nil
}

// shrink scales img down so its long side is at most limit, averaging the
// source pixels under each target pixel. It never scales up.
func shrink(img image.Image, limit int) image.Image {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	long := max(w, h)
	if long <= limit {
		return img
	}
	nw, nh := max(1, w*limit/long), max(1, h*limit/long)
	dst := image.NewRGBA(image.Rect(0, 0, nw, nh))
	for y := range nh {
		y0, y1 := b.Min.Y+y*h/nh, b.Min.Y+(y+1)*h/nh
		for x := range nw {
			x0, x1 := b.Min.X+x*w/nw, b.Min.X+(x+1)*w/nw
			var r, g, bl, n uint64
			for sy := y0; sy < max(y1, y0+1); sy++ {
				for sx := x0; sx < max(x1, x0+1); sx++ {
					cr, cg, cb, _ := img.At(sx, sy).RGBA()
					r, g, bl, n = r+uint64(cr), g+uint64(cg), bl+uint64(cb), n+1
				}
			}
			dst.Set(x, y, color.RGBA64{R: uint16(r / n), G: uint16(g / n), B: uint16(bl / n), A: 0xffff}) //nolint:gosec // averages of uint16 fit uint16
		}
	}
	return dst
}

// loadMeal loads every photo of one meal, resized, in the given order.
func loadMeal(paths []string) ([][]byte, error) {
	out := make([][]byte, 0, len(paths))
	for _, p := range paths {
		b, err := loadPhoto(p)
		if err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, nil
}
