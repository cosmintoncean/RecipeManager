//! Speech to text with whisper.cpp, running on this computer. The model file is downloaded only when the
//! user asks, from the address below, and is checked against a fixed checksum before it is used.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::{AppHandle, Emitter};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

const MODEL_FILE: &str = "ggml-small.bin";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin";
const MODEL_SHA256: &str = "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";
const MODEL_BYTES: u64 = 487_601_967;
/// Whisper reads 16 kHz audio; this is about 20 minutes of it.
const MAX_SAMPLES: usize = 16_000 * 60 * 20;

static DOWNLOADING: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    installed: bool,
    size_bytes: u64,
    downloading: bool,
}

#[derive(Serialize, Clone)]
struct Progress {
    done: u64,
    total: u64,
}

fn model_path(dir: &Path) -> PathBuf {
    dir.join("models").join(MODEL_FILE)
}

pub fn status(dir: &Path) -> Status {
    Status {
        installed: model_path(dir).is_file(),
        size_bytes: MODEL_BYTES,
        downloading: DOWNLOADING.load(Ordering::SeqCst),
    }
}

pub fn remove(dir: &Path) -> Result<(), String> {
    match fs::remove_file(model_path(dir)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Downloads the model to a temporary file, checks it, then moves it into place.
pub fn download(app: &AppHandle, dir: &Path) -> Result<(), String> {
    if DOWNLOADING.swap(true, Ordering::SeqCst) {
        return Err("The model is already being downloaded.".into());
    }
    let result = download_inner(app, dir);
    DOWNLOADING.store(false, Ordering::SeqCst);
    result
}

fn download_inner(app: &AppHandle, dir: &Path) -> Result<(), String> {
    let target = model_path(dir);
    fs::create_dir_all(target.parent().unwrap()).map_err(|e| e.to_string())?;
    let partial = target.with_extension("bin.part");
    let mut response = ureq::get(MODEL_URL)
        .call()
        .map_err(|e| format!("Could not reach the download server ({e}). Check your internet connection."))?;
    let total = response.body().content_length().unwrap_or(MODEL_BYTES);
    let mut reader = response.body_mut().as_reader();
    let mut file = fs::File::create(&partial).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 256 * 1024];
    let (mut done, mut announced) = (0u64, 0u64);
    loop {
        let read = reader.read(&mut buffer).map_err(|e| {
            let _ = fs::remove_file(&partial);
            format!("The download was interrupted ({e}). Try again.")
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        file.write_all(&buffer[..read]).map_err(|e| e.to_string())?;
        done += read as u64;
        if done - announced > total / 200 {
            announced = done;
            let _ = app.emit("speech-download", Progress { done, total });
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);
    let digest: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if digest != MODEL_SHA256 {
        let _ = fs::remove_file(&partial);
        return Err("The downloaded file did not match its checksum, so it was deleted. Try again.".into());
    }
    fs::rename(&partial, &target).map_err(|e| e.to_string())?;
    let _ = app.emit("speech-download", Progress { done: total, total });
    Ok(())
}

/// Turns 16 kHz mono audio (little-endian f32 bytes) into text.
pub fn transcribe(app: &AppHandle, dir: &Path, bytes: &[u8], language: &str) -> Result<String, String> {
    let model = model_path(dir);
    if !model.is_file() {
        return Err("The speech model is not installed. Download it in Settings first.".into());
    }
    let samples: Vec<f32> = bytes.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
    if samples.is_empty() {
        return Err("There was no sound to read.".into());
    }
    if samples.len() > MAX_SAMPLES {
        return Err("That recording is longer than 20 minutes.".into());
    }
    if language.len() > 5 || !language.chars().all(|c| c.is_ascii_lowercase()) {
        return Err("Unknown language.".into());
    }

    // Loaded from memory rather than by path, so a user name with accents cannot stop the file from opening.
    let weights = fs::read(&model).map_err(|e| format!("The speech model could not be read ({e})."))?;
    let context = WhisperContext::new_from_buffer_with_params(&weights, WhisperContextParameters::default())
        .map_err(|e| format!("The speech model could not be loaded ({e}). Remove it in Settings and download it again."))?;
    drop(weights);
    let mut state = context.create_state().map_err(|e| e.to_string())?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some(language));
    params.set_translate(false);
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    params.set_n_threads(std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(8) as i32);
    let reporter = app.clone();
    params.set_progress_callback_safe(move |percent: i32| {
        let _ = reporter.emit("speech-progress", percent);
    });
    state.full(params, &samples).map_err(|e| format!("Speech recognition failed ({e})."))?;

    let text: Vec<String> = state.as_iter().map(|segment| segment.to_string().trim().to_string()).filter(|s| !s.is_empty()).collect();
    Ok(text.join(" "))
}
