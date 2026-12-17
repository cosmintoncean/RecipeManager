//! Text recognition with the engine built into Windows: offline, nothing to download.

use serde::Serialize;

#[derive(Serialize)]
pub struct Line {
    text: String,
    x: f32,
    y: f32,
    width: f32,
    height: f32,
}

#[cfg(windows)]
pub fn recognize(image: &[u8]) -> Result<Vec<Line>, String> {
    use windows::{
        Graphics::Imaging::BitmapDecoder,
        Media::Ocr::OcrEngine,
        Storage::Streams::{DataWriter, InMemoryRandomAccessStream},
    };

    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|_| {
        "Windows has no text recognition for your language. Add one in Windows Settings under Time & language."
            .to_string()
    })?;

    let run = || -> windows::core::Result<Vec<Line>> {
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(image)?;
        writer.StoreAsync()?.join()?;
        writer.DetachStream()?;
        stream.Seek(0)?;
        let bitmap = BitmapDecoder::CreateAsync(&stream)?.join()?.GetSoftwareBitmapAsync()?.join()?;
        let result = engine.RecognizeAsync(&bitmap)?.join()?;

        let mut lines = Vec::new();
        for line in result.Lines()? {
            // A line has no box of its own, so take the box around its words.
            let (mut left, mut top, mut right, mut bottom) = (f32::MAX, f32::MAX, 0.0f32, 0.0f32);
            for word in line.Words()? {
                let r = word.BoundingRect()?;
                left = left.min(r.X);
                top = top.min(r.Y);
                right = right.max(r.X + r.Width);
                bottom = bottom.max(r.Y + r.Height);
            }
            lines.push(Line {
                text: line.Text()?.to_string_lossy(),
                x: left,
                y: top,
                width: right - left,
                height: bottom - top,
            });
        }
        Ok(lines)
    };
    run().map_err(|e| format!("That picture could not be read: {}", e.message()))
}

#[cfg(not(windows))]
pub fn recognize(_image: &[u8]) -> Result<Vec<Line>, String> {
    Err("Reading text from photos is only available on Windows for now.".into())
}
