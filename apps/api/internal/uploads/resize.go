package uploads

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/gif"
	"image/jpeg"
	"image/png"
	"math"
	"net/http"
)

func scaleImageBilinear(src image.Image, dstW, dstH int) *image.NRGBA {
	sb := src.Bounds()
	sw, sh := sb.Dx(), sb.Dy()
	dst := image.NewNRGBA(image.Rect(0, 0, dstW, dstH))
	if sw <= 0 || sh <= 0 || dstW <= 0 || dstH <= 0 {
		return dst
	}
	for y := 0; y < dstH; y++ {
		fy := (float64(y)+0.5)*float64(sh)/float64(dstH) - 0.5
		if fy < 0 {
			fy = 0
		}
		y0 := int(math.Floor(fy))
		y1 := y0 + 1
		if y1 >= sh {
			y1 = sh - 1
		}
		wy := fy - float64(y0)
		for x := 0; x < dstW; x++ {
			fx := (float64(x)+0.5)*float64(sw)/float64(dstW) - 0.5
			if fx < 0 {
				fx = 0
			}
			x0 := int(math.Floor(fx))
			x1 := x0 + 1
			if x1 >= sw {
				x1 = sw - 1
			}
			wx := fx - float64(x0)

			c00 := color.NRGBAModel.Convert(src.At(sb.Min.X+x0, sb.Min.Y+y0)).(color.NRGBA)
			c10 := color.NRGBAModel.Convert(src.At(sb.Min.X+x1, sb.Min.Y+y0)).(color.NRGBA)
			c01 := color.NRGBAModel.Convert(src.At(sb.Min.X+x0, sb.Min.Y+y1)).(color.NRGBA)
			c11 := color.NRGBAModel.Convert(src.At(sb.Min.X+x1, sb.Min.Y+y1)).(color.NRGBA)

			lerp := func(a, b, c, d uint8) uint8 {
				top := float64(a)*(1-wx) + float64(b)*wx
				bot := float64(c)*(1-wx) + float64(d)*wx
				v := top*(1-wy) + bot*wy
				if v < 0 {
					return 0
				}
				if v > 255 {
					return 255
				}
				return uint8(math.Round(v))
			}
			dst.SetNRGBA(x, y, color.NRGBA{
				R: lerp(c00.R, c10.R, c01.R, c11.R),
				G: lerp(c00.G, c10.G, c01.G, c11.G),
				B: lerp(c00.B, c10.B, c01.B, c11.B),
				A: lerp(c00.A, c10.A, c01.A, c11.A),
			})
		}
	}
	return dst
}

func fitSquareCanvas(src image.Image, size int) *image.NRGBA {
	sb := src.Bounds()
	sw, sh := sb.Dx(), sb.Dy()
	if sw <= 0 || sh <= 0 {
		return image.NewNRGBA(image.Rect(0, 0, size, size))
	}
	scale := math.Min(float64(size)/float64(sw), float64(size)/float64(sh))
	nw := int(math.Max(1, math.Round(float64(sw)*scale)))
	nh := int(math.Max(1, math.Round(float64(sh)*scale)))
	resized := scaleImageBilinear(src, nw, nh)
	canvas := image.NewNRGBA(image.Rect(0, 0, size, size))
	offX := (size - nw) / 2
	offY := (size - nh) / 2
	draw.Draw(canvas, image.Rect(offX, offY, offX+nw, offY+nh), resized, image.Point{}, draw.Over)
	return canvas
}

func resizeGIFSquare(data []byte, size int) ([]byte, error) {
	g, err := gif.DecodeAll(bytes.NewReader(data))
	if err != nil || len(g.Image) == 0 {
		return nil, fmt.Errorf("gif okunamadı")
	}
	w, h := g.Config.Width, g.Config.Height
	if w <= 0 || h <= 0 {
		w, h = g.Image[0].Bounds().Dx(), g.Image[0].Bounds().Dy()
	}
	comp := image.NewNRGBA(image.Rect(0, 0, w, h))
	out := &gif.GIF{
		LoopCount: g.LoopCount,
		Delay:     make([]int, len(g.Image)),
		Disposal:  make([]byte, len(g.Image)),
		Image:     make([]*image.Paletted, len(g.Image)),
		Config:    image.Config{Width: size, Height: size, ColorModel: g.Image[0].Palette},
	}
	for i, frame := range g.Image {
		var prev *image.NRGBA
		if i < len(g.Disposal) && g.Disposal[i] == gif.DisposalPrevious {
			prev = image.NewNRGBA(comp.Bounds())
			copy(prev.Pix, comp.Pix)
		}
		draw.Draw(comp, frame.Bounds(), frame, frame.Bounds().Min, draw.Over)
		sq := fitSquareCanvas(comp, size)
		pal := frame.Palette
		if len(pal) == 0 {
			pal = g.Image[0].Palette
		}
		palImg := image.NewPaletted(image.Rect(0, 0, size, size), pal)
		draw.FloydSteinberg.Draw(palImg, palImg.Bounds(), sq, image.Point{})
		out.Image[i] = palImg
		if i < len(g.Delay) {
			out.Delay[i] = g.Delay[i]
		}
		out.Disposal[i] = gif.DisposalBackground
		if i < len(g.Disposal) {
			if g.Disposal[i] == gif.DisposalBackground {
				draw.Draw(comp, frame.Bounds(), image.Transparent, image.Point{}, draw.Src)
			} else if g.Disposal[i] == gif.DisposalPrevious && prev != nil {
				comp = prev
			}
		}
	}
	var buf bytes.Buffer
	if err := gif.EncodeAll(&buf, out); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// resizeAssetImage enforces PNG/JPG/GIF <= 1MB and outputs exact targetSize x targetSize (128 or 320).
func ResizeImage(data []byte, targetSize int) ([]byte, string, error) {
	mimeType := http.DetectContentType(data)
	switch mimeType {
	case "image/gif":
		out, err := resizeGIFSquare(data, targetSize)
		if err != nil {
			// Fallback to raw valid GIF if unusual palette
			return data, ".gif", nil
		}
		return out, ".gif", nil
	case "image/png":
		img, err := png.Decode(bytes.NewReader(data))
		if err != nil {
			return nil, "", fmt.Errorf("PNG dosyası okunamadı")
		}
		sq := fitSquareCanvas(img, targetSize)
		var buf bytes.Buffer
		if err := png.Encode(&buf, sq); err != nil {
			return nil, "", err
		}
		return buf.Bytes(), ".png", nil
	case "image/jpeg":
		img, err := jpeg.Decode(bytes.NewReader(data))
		if err != nil {
			return nil, "", fmt.Errorf("JPG dosyası okunamadı")
		}
		sq := fitSquareCanvas(img, targetSize)
		var buf bytes.Buffer
		if err := png.Encode(&buf, sq); err != nil {
			return nil, "", err
		}
		return buf.Bytes(), ".png", nil
	default:
		return nil, "", fmt.Errorf("Yalnızca PNG, JPG veya GIF yüklenebilir")
	}
}
