package scan

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
)

const (
	// ThumbnailSide is the longest side of a stored thumbnail, in pixels.
	ThumbnailSide    = 480
	thumbnailQuality = 78

	// A small JPEG can unpack to a huge picture, so its size is checked before
	// decoding. The app sends photos of at most 1600 px and thumbnails of 480 px.

	// MaxPhotoPixels is the largest photo a scan reads.
	MaxPhotoPixels = 4_000_000
	// MaxThumbnailPixels is the largest thumbnail a save accepts.
	MaxThumbnailPixels = 1_000_000

	maxDecodes = 2
)

// decodeSlots limits how many pictures are unpacked in memory at once.
var decodeSlots = make(chan struct{}, maxDecodes)

// ErrNotJPEG means the bytes are not a JPEG the server can read.
var ErrNotJPEG = errors.New("not a readable JPEG")

// Thumbnail decodes a JPEG and encodes a new one at most ThumbnailSide px on
// the long side. The new file is written from the decoded pixels only, so no
// EXIF, GPS or other metadata of the original survives. A picture of more than
// maxPixels is refused.
func Thumbnail(jpegBytes []byte, maxPixels int) ([]byte, error) {
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(jpegBytes))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width*cfg.Height > maxPixels {
		return nil, ErrNotJPEG
	}
	decodeSlots <- struct{}{}
	defer func() { <-decodeSlots }()
	img, err := jpeg.Decode(bytes.NewReader(jpegBytes))
	if err != nil {
		return nil, ErrNotJPEG
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, shrink(img, ThumbnailSide), &jpeg.Options{Quality: thumbnailQuality}); err != nil {
		return nil, fmt.Errorf("encode thumbnail: %w", err)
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
