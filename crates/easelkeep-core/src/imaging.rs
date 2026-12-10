//! Turning a photo of a piece into the start of a record: an untouched copy
//! of the original, a display copy and a thumbnail (both upright, whatever
//! the camera's EXIF orientation), the date it was taken, and the piece's
//! dominant colours.

use std::io::Cursor;
use std::path::Path;

use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageReader, RgbImage};
use serde::Serialize;

use crate::error::{Error, Result};
use crate::library::{write_atomic, Library, IMAGES};

pub const DISPLAY_EDGE: u32 = 2048;
pub const THUMB_EDGE: u32 = 560;
const JPEG_QUALITY: u8 = 86;
const PALETTE_SIZE: usize = 5;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ImportedImage {
    /// Library-relative paths, always with `/` separators.
    pub original: String,
    pub display: String,
    pub thumb: String,
    /// Size of the upright image in pixels.
    pub width: u32,
    pub height: u32,
    /// `YYYY-MM-DDTHH:MM:SS` from EXIF `DateTimeOriginal`, when present.
    pub taken_at: Option<String>,
    pub camera: Option<String>,
    /// Dominant colours as `#rrggbb`, most common first.
    pub palette: Vec<String>,
    pub file_name: String,
    pub file_size: u64,
}

#[derive(Debug, Default, Clone, PartialEq)]
struct ExifInfo {
    orientation: u32,
    taken_at: Option<String>,
    camera: Option<String>,
}

pub fn is_supported_extension(path: &Path) -> bool {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    matches!(
        ext.as_str(),
        "jpg" | "jpeg" | "png" | "webp" | "tif" | "tiff" | "bmp" | "gif"
    ) || (cfg!(target_os = "macos") && matches!(ext.as_str(), "heic" | "heif"))
}

/// Imports the photo at `source` into `images/<key>/`.
pub fn import_file(library: &Library, source: &Path, key: &str) -> Result<ImportedImage> {
    let bytes = std::fs::read(source)?;
    let file_name = source
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "photo".to_string());
    match import_bytes(library, &bytes, &file_name, key) {
        Ok(imported) => Ok(imported),
        Err(err) if is_heif(&file_name) => convert_heif(source)
            .and_then(|jpeg| import_bytes(library, &jpeg, &file_name, key))
            .map_err(|_| err),
        Err(err) => Err(err),
    }
}

/// Imports a photo already in memory. `file_name` is only used to keep the
/// original's extension and to report back to the UI.
pub fn import_bytes(
    library: &Library,
    bytes: &[u8],
    file_name: &str,
    key: &str,
) -> Result<ImportedImage> {
    validate_key(key)?;
    let exif = read_exif(bytes);
    let decoded = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()?
        .decode()
        .map_err(|e| {
            if is_heif(file_name) {
                Error::Unsupported(
                    "HEIC photos can only be imported on macOS. Export the photo as JPEG and try again."
                        .into(),
                )
            } else {
                Error::Image(e)
            }
        })?;
    let upright = orient(decoded, exif.orientation);
    let (width, height) = upright.dimensions();

    let ext = Path::new(file_name)
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase())
        .filter(|e| e.chars().all(|c| c.is_ascii_alphanumeric()) && e.len() <= 5)
        .unwrap_or_else(|| "jpg".into());
    let base = format!("{IMAGES}/{key}");
    let original = format!("{base}/original.{ext}");
    let display = format!("{base}/display.jpg");
    let thumb = format!("{base}/thumb.jpg");

    write_atomic(&library.resolve(&original)?, bytes)?;
    let display_img = shrink(&upright, DISPLAY_EDGE);
    write_atomic(&library.resolve(&display)?, &encode_jpeg(&display_img)?)?;
    let thumb_img = shrink(&display_img, THUMB_EDGE);
    write_atomic(&library.resolve(&thumb)?, &encode_jpeg(&thumb_img)?)?;

    Ok(ImportedImage {
        original,
        display,
        thumb,
        width,
        height,
        taken_at: exif.taken_at,
        camera: exif.camera,
        palette: palette(&thumb_img, PALETTE_SIZE),
        file_name: file_name.to_string(),
        file_size: bytes.len() as u64,
    })
}

fn validate_key(key: &str) -> Result<()> {
    let ok = !key.is_empty()
        && key.len() <= 120
        && !key.starts_with('/')
        && key
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '/'));
    if ok {
        Ok(())
    } else {
        Err(Error::PathOutsideLibrary(key.to_string()))
    }
}

fn is_heif(file_name: &str) -> bool {
    let lower = file_name.to_ascii_lowercase();
    lower.ends_with(".heic") || lower.ends_with(".heif")
}

#[cfg(target_os = "macos")]
fn convert_heif(source: &Path) -> Result<Vec<u8>> {
    // macOS ships `sips`, which decodes HEIC natively.
    let out = std::env::temp_dir().join(format!(
        "easelkeep-heic-{}-{}.jpg",
        std::process::id(),
        chrono::Utc::now().timestamp_nanos_opt().unwrap_or_default()
    ));
    let status = std::process::Command::new("/usr/bin/sips")
        .args(["-s", "format", "jpeg"])
        .arg(source)
        .arg("--out")
        .arg(&out)
        .output()?;
    if !status.status.success() {
        return Err(Error::Unsupported(
            "macOS could not convert that HEIC photo".into(),
        ));
    }
    let bytes = std::fs::read(&out)?;
    let _ = std::fs::remove_file(&out);
    Ok(bytes)
}

#[cfg(not(target_os = "macos"))]
fn convert_heif(_source: &Path) -> Result<Vec<u8>> {
    Err(Error::Unsupported(
        "HEIC photos can only be imported on macOS".into(),
    ))
}

fn read_exif(bytes: &[u8]) -> ExifInfo {
    let mut info = ExifInfo {
        orientation: 1,
        ..ExifInfo::default()
    };
    let Ok(exif) = exif::Reader::new().read_from_container(&mut Cursor::new(bytes)) else {
        return info;
    };
    if let Some(field) = exif.get_field(exif::Tag::Orientation, exif::In::PRIMARY) {
        if let Some(value) = field.value.get_uint(0) {
            info.orientation = value;
        }
    }
    let ascii = |tag| {
        exif.get_field(tag, exif::In::PRIMARY)
            .and_then(|f| match &f.value {
                exif::Value::Ascii(parts) => parts.first().map(|p| {
                    String::from_utf8_lossy(p)
                        .trim()
                        .trim_end_matches('\0')
                        .to_string()
                }),
                _ => None,
            })
            .filter(|s| !s.is_empty())
    };
    info.taken_at = ascii(exif::Tag::DateTimeOriginal)
        .or_else(|| ascii(exif::Tag::DateTime))
        .and_then(|raw| exif_datetime(&raw));
    info.camera = match (ascii(exif::Tag::Make), ascii(exif::Tag::Model)) {
        (Some(make), Some(model)) if model.starts_with(&make) => Some(model),
        (Some(make), Some(model)) => Some(format!("{make} {model}")),
        (None, Some(model)) => Some(model),
        (Some(make), None) => Some(make),
        (None, None) => None,
    };
    info
}

/// `2024:05:01 12:34:56` → `2024-05-01T12:34:56`.
fn exif_datetime(raw: &str) -> Option<String> {
    let parsed = chrono::NaiveDateTime::parse_from_str(raw.trim(), "%Y:%m:%d %H:%M:%S").ok()?;
    Some(parsed.format("%Y-%m-%dT%H:%M:%S").to_string())
}

fn orient(img: DynamicImage, orientation: u32) -> DynamicImage {
    match orientation {
        2 => img.fliph(),
        3 => img.rotate180(),
        4 => img.flipv(),
        5 => img.rotate90().fliph(),
        6 => img.rotate90(),
        7 => img.rotate270().fliph(),
        8 => img.rotate270(),
        _ => img,
    }
}

fn shrink(img: &DynamicImage, edge: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    if w <= edge && h <= edge {
        img.clone()
    } else {
        img.resize(edge, edge, FilterType::CatmullRom)
    }
}

/// Flattens transparency onto white (paper) rather than black.
fn to_rgb_on_white(img: &DynamicImage) -> RgbImage {
    if !img.color().has_alpha() {
        return img.to_rgb8();
    }
    let rgba = img.to_rgba8();
    let mut out = RgbImage::new(rgba.width(), rgba.height());
    for (x, y, px) in rgba.enumerate_pixels() {
        let a = u32::from(px[3]);
        let blend = |c: u8| ((u32::from(c) * a + 255 * (255 - a)) / 255) as u8;
        out.put_pixel(x, y, image::Rgb([blend(px[0]), blend(px[1]), blend(px[2])]));
    }
    out
}

fn encode_jpeg(img: &DynamicImage) -> Result<Vec<u8>> {
    let rgb = to_rgb_on_white(img);
    let mut buf = Vec::new();
    JpegEncoder::new_with_quality(&mut buf, JPEG_QUALITY).encode_image(&rgb)?;
    Ok(buf)
}

/// Median-cut colour quantisation on a small copy of the image. Returns the
/// `count` most populous colours, skipping near-duplicates.
pub fn palette(img: &DynamicImage, count: usize) -> Vec<String> {
    let small = to_rgb_on_white(&img.thumbnail(96, 96));
    let pixels: Vec<[u8; 3]> = small.pixels().map(|p| p.0).collect();
    if pixels.is_empty() {
        return Vec::new();
    }
    let mut boxes = vec![pixels];
    // Split until we have a few more boxes than colours wanted, then pick
    // the biggest distinct ones.
    while boxes.len() < count * 3 {
        let Some((index, channel)) = boxes
            .iter()
            .enumerate()
            .filter(|(_, b)| b.len() > 1)
            .map(|(i, b)| {
                let (channel, range) = widest_channel(b);
                (i, channel, range as usize * b.len())
            })
            .max_by_key(|(_, _, score)| *score)
            .filter(|(_, _, score)| *score > 0)
            .map(|(i, channel, _)| (i, channel))
        else {
            break;
        };
        let mut bucket = boxes.swap_remove(index);
        bucket.sort_unstable_by_key(|p| p[channel]);
        let upper = bucket.split_off(bucket.len() / 2);
        boxes.push(bucket);
        boxes.push(upper);
    }
    // Ignore slivers (anti-aliased edges, specks of dust) under 3%.
    let min_population = (small.pixels().len() * 3).div_ceil(100);
    let mut colours: Vec<([u8; 3], usize)> = boxes
        .iter()
        .filter(|b| b.len() >= min_population.max(1))
        .map(|b| (average(b), b.len()))
        .collect();
    colours.sort_by_key(|c| std::cmp::Reverse(c.1));
    let mut picked: Vec<[u8; 3]> = Vec::new();
    for (colour, _) in colours {
        if picked.iter().all(|p| distance(p, &colour) > 28.0) {
            picked.push(colour);
        }
        if picked.len() == count {
            break;
        }
    }
    picked
        .into_iter()
        .map(|[r, g, b]| format!("#{r:02x}{g:02x}{b:02x}"))
        .collect()
}

fn widest_channel(pixels: &[[u8; 3]]) -> (usize, u8) {
    (0..3)
        .map(|c| {
            let (min, max) = pixels
                .iter()
                .fold((255u8, 0u8), |(lo, hi), p| (lo.min(p[c]), hi.max(p[c])));
            (c, max - min)
        })
        .max_by_key(|(_, range)| *range)
        .unwrap_or((0, 0))
}

fn average(pixels: &[[u8; 3]]) -> [u8; 3] {
    let mut sum = [0u64; 3];
    for p in pixels {
        for c in 0..3 {
            sum[c] += u64::from(p[c]);
        }
    }
    let n = pixels.len() as u64;
    [(sum[0] / n) as u8, (sum[1] / n) as u8, (sum[2] / n) as u8]
}

fn distance(a: &[u8; 3], b: &[u8; 3]) -> f64 {
    let d = |i: usize| f64::from(a[i]) - f64::from(b[i]);
    (d(0).powi(2) + d(1).powi(2) + d(2).powi(2)).sqrt()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgb, Rgba, RgbaImage};

    fn two_tone_png(w: u32, h: u32) -> Vec<u8> {
        let img = RgbImage::from_fn(w, h, |x, _| {
            if x < w / 2 {
                Rgb([200, 60, 40])
            } else {
                Rgb([30, 60, 120])
            }
        });
        let mut buf = Vec::new();
        DynamicImage::ImageRgb8(img)
            .write_to(&mut Cursor::new(&mut buf), ImageFormat::Png)
            .unwrap();
        buf
    }

    #[test]
    fn imports_and_resizes() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        let png = two_tone_png(3000, 1500);
        let out = import_bytes(&lib, &png, "Harbor at dusk.png", "w1/a1").unwrap();
        assert_eq!((out.width, out.height), (3000, 1500));
        assert_eq!(out.original, "images/w1/a1/original.png");
        assert_eq!(out.file_size, png.len() as u64);

        let display = image::open(lib.resolve(&out.display).unwrap()).unwrap();
        assert_eq!(display.dimensions(), (DISPLAY_EDGE, DISPLAY_EDGE / 2));
        let thumb = image::open(lib.resolve(&out.thumb).unwrap()).unwrap();
        assert_eq!(thumb.dimensions().0, THUMB_EDGE);
        assert_eq!(
            std::fs::read(lib.resolve(&out.original).unwrap()).unwrap(),
            png
        );

        assert_eq!(out.palette.len(), 2, "two flat colours: {:?}", out.palette);
        assert!(out.palette.iter().any(|c| c == "#c83c28"));
        assert!(out.palette.iter().any(|c| c == "#1e3c78"));
        assert_eq!(out.taken_at, None);
    }

    #[test]
    fn rejects_unsafe_keys_and_bad_data() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        let png = two_tone_png(10, 10);
        for key in ["../x", "/abs", "a/../b", "", "a b", "a//b"] {
            assert!(import_bytes(&lib, &png, "x.png", key).is_err(), "{key}");
        }
        assert!(import_bytes(&lib, b"not an image", "x.jpg", "ok").is_err());
        let heic = import_bytes(&lib, b"not an image", "IMG_0001.HEIC", "ok").unwrap_err();
        assert!(heic.to_string().contains("HEIC"));
    }

    #[test]
    fn flattens_transparency_onto_white() {
        let img = DynamicImage::ImageRgba8(RgbaImage::from_pixel(4, 4, Rgba([0, 0, 0, 0])));
        let rgb = to_rgb_on_white(&img);
        assert_eq!(rgb.get_pixel(0, 0), &Rgb([255, 255, 255]));
    }

    #[test]
    fn orientation_rotates() {
        let img = DynamicImage::ImageRgb8(RgbImage::new(40, 10));
        assert_eq!(orient(img.clone(), 6).dimensions(), (10, 40));
        assert_eq!(orient(img.clone(), 8).dimensions(), (10, 40));
        assert_eq!(orient(img, 3).dimensions(), (40, 10));
    }

    #[test]
    fn parses_exif_dates() {
        assert_eq!(
            exif_datetime("2024:05:01 12:34:56").as_deref(),
            Some("2024-05-01T12:34:56")
        );
        assert_eq!(exif_datetime("0000:00:00 00:00:00"), None);
    }

    #[test]
    fn reads_exif_from_a_jpeg() {
        // A minimal JPEG with an APP1 EXIF block: orientation 6, a camera
        // model and DateTimeOriginal.
        let jpeg = jpeg_with_exif();
        let info = read_exif(&jpeg);
        assert_eq!(info.orientation, 6);
        assert_eq!(info.camera.as_deref(), Some("Easel Cam"));
        assert_eq!(info.taken_at.as_deref(), Some("2025-03-14T09:26:53"));

        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        let out = import_bytes(&lib, &jpeg, "studio.jpg", "w2/b").unwrap();
        // 16×8 rotated by EXIF orientation 6 becomes 8×16.
        assert_eq!((out.width, out.height), (8, 16));
        assert_eq!(out.taken_at.as_deref(), Some("2025-03-14T09:26:53"));
    }

    fn jpeg_with_exif() -> Vec<u8> {
        let mut plain = Vec::new();
        JpegEncoder::new(&mut plain)
            .encode_image(&RgbImage::from_pixel(16, 8, Rgb([120, 90, 60])))
            .unwrap();

        // Build a little-endian TIFF structure by hand.
        let model = b"Easel Cam\0";
        let date = b"2025:03:14 09:26:53\0";
        let mut tiff: Vec<u8> = Vec::new();
        tiff.extend_from_slice(b"II*\0");
        tiff.extend_from_slice(&8u32.to_le_bytes());
        // IFD0: Orientation, Model, ExifIFDPointer
        let ifd0_entries = 3u16;
        let ifd0_size = 2 + 12 * u32::from(ifd0_entries) + 4;
        let model_offset = 8 + ifd0_size;
        let exif_ifd_offset = model_offset + model.len() as u32;
        tiff.extend_from_slice(&ifd0_entries.to_le_bytes());
        // Orientation (0x0112) SHORT 1 = 6
        tiff.extend_from_slice(&0x0112u16.to_le_bytes());
        tiff.extend_from_slice(&3u16.to_le_bytes());
        tiff.extend_from_slice(&1u32.to_le_bytes());
        tiff.extend_from_slice(&6u16.to_le_bytes());
        tiff.extend_from_slice(&0u16.to_le_bytes());
        // Model (0x0110) ASCII
        tiff.extend_from_slice(&0x0110u16.to_le_bytes());
        tiff.extend_from_slice(&2u16.to_le_bytes());
        tiff.extend_from_slice(&(model.len() as u32).to_le_bytes());
        tiff.extend_from_slice(&model_offset.to_le_bytes());
        // ExifIFD pointer (0x8769) LONG
        tiff.extend_from_slice(&0x8769u16.to_le_bytes());
        tiff.extend_from_slice(&4u16.to_le_bytes());
        tiff.extend_from_slice(&1u32.to_le_bytes());
        tiff.extend_from_slice(&exif_ifd_offset.to_le_bytes());
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(model);
        // Exif IFD: DateTimeOriginal (0x9003)
        let date_offset = exif_ifd_offset + 2 + 12 + 4;
        tiff.extend_from_slice(&1u16.to_le_bytes());
        tiff.extend_from_slice(&0x9003u16.to_le_bytes());
        tiff.extend_from_slice(&2u16.to_le_bytes());
        tiff.extend_from_slice(&(date.len() as u32).to_le_bytes());
        tiff.extend_from_slice(&date_offset.to_le_bytes());
        tiff.extend_from_slice(&0u32.to_le_bytes());
        tiff.extend_from_slice(date);

        let mut app1 = Vec::new();
        app1.extend_from_slice(b"Exif\0\0");
        app1.extend_from_slice(&tiff);
        let mut out = vec![0xFF, 0xD8, 0xFF, 0xE1];
        out.extend_from_slice(&((app1.len() + 2) as u16).to_be_bytes());
        out.extend_from_slice(&app1);
        out.extend_from_slice(&plain[2..]); // skip the original SOI marker
        out
    }
}
